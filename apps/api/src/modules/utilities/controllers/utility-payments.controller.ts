import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import {
  type PaymentListQuery,
  PaymentListQuerySchema,
  type VoidPaymentInput,
  VoidPaymentSchema,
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
import { UtilityPaymentsService } from '../services/utility-payments.service';

@Controller('households/:householdId/utility-payments')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class UtilityPaymentsController {
  constructor(private readonly payments: UtilityPaymentsService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  list(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(PaymentListQuerySchema)) query: unknown,
  ) {
    return this.payments.list(ctx, query as PaymentListQuery);
  }

  @Post(':paymentId/void')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN')
  void(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('paymentId', UuidParamPipe) paymentId: string,
    @Body(new ZodValidationPipe(VoidPaymentSchema)) body: unknown,
  ) {
    return this.payments.void(ctx, paymentId, (body as VoidPaymentInput).reason);
  }
}
