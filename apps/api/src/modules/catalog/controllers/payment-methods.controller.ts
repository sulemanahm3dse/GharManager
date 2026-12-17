import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CategoryListQuerySchema,
  CreatePaymentMethodSchema,
  type PaymentMethodType,
  UpdatePaymentMethodSchema,
} from '@gharmanager/shared';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import { type HouseholdContext } from '../../../common/context/household-context';
import { CurrentHousehold } from '../../../common/decorators/current-context.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { HouseholdGuard } from '../../../common/guards/household.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { UuidParamPipe } from '../../../common/pipes/uuid-param.pipe';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { PaymentMethodsService } from '../services/payment-methods.service';

@Controller('households/:householdId/payment-methods')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class PaymentMethodsController {
  constructor(private readonly methods: PaymentMethodsService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  list(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(CategoryListQuerySchema)) query: unknown,
  ) {
    const parsed = query as { includeArchived?: boolean };
    return this.methods.list(ctx, parsed.includeArchived ?? false);
  }

  @Post()
  @Roles('OWNER', 'ADMIN')
  create(
    @CurrentHousehold() ctx: HouseholdContext,
    @Body(new ZodValidationPipe(CreatePaymentMethodSchema)) body: unknown,
  ) {
    return this.methods.create(ctx, body as { name: string; type: PaymentMethodType });
  }

  @Patch(':paymentMethodId')
  @Roles('OWNER', 'ADMIN')
  update(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('paymentMethodId', UuidParamPipe) paymentMethodId: string,
    @Body(new ZodValidationPipe(UpdatePaymentMethodSchema)) body: unknown,
  ) {
    return this.methods.update(
      ctx,
      paymentMethodId,
      body as { name?: string; type?: PaymentMethodType; isActive?: boolean },
    );
  }

  @Post(':paymentMethodId/archive')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN')
  archive(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('paymentMethodId', UuidParamPipe) paymentMethodId: string,
  ) {
    return this.methods.archive(ctx, paymentMethodId);
  }
}
