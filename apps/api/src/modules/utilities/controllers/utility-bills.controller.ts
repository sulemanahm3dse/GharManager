import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { type Response } from 'express';
import {
  type BillListQuery,
  BillListQuerySchema,
  type CreateUtilityBillInput,
  CreateUtilityBillSchema,
  type CreateUtilityPaymentInput,
  CreateUtilityPaymentSchema,
  type UpdateUtilityBillInput,
  UpdateUtilityBillSchema,
  type VoidBillInput,
  VoidBillSchema,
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
import { UtilityBillsService } from '../services/utility-bills.service';
import { UtilityPaymentsService } from '../services/utility-payments.service';

@Controller('households/:householdId/utility-bills')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class UtilityBillsController {
  constructor(
    private readonly bills: UtilityBillsService,
    private readonly payments: UtilityPaymentsService,
  ) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  list(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(BillListQuerySchema)) query: unknown,
  ) {
    return this.bills.list(ctx, query as BillListQuery);
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  create(
    @CurrentHousehold() ctx: HouseholdContext,
    @Body(new ZodValidationPipe(CreateUtilityBillSchema)) body: unknown,
  ) {
    return this.bills.create(ctx, body as CreateUtilityBillInput);
  }

  @Get(':billId')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  get(@CurrentHousehold() ctx: HouseholdContext, @Param('billId', UuidParamPipe) billId: string) {
    return this.bills.get(ctx, billId);
  }

  @Patch(':billId')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  update(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('billId', UuidParamPipe) billId: string,
    @Body(new ZodValidationPipe(UpdateUtilityBillSchema)) body: unknown,
  ) {
    return this.bills.update(ctx, billId, body as UpdateUtilityBillInput);
  }

  @Post(':billId/void')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN')
  void(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('billId', UuidParamPipe) billId: string,
    @Body(new ZodValidationPipe(VoidBillSchema)) body: unknown,
  ) {
    return this.bills.void(ctx, billId, (body as VoidBillInput).reason);
  }

  @Get(':billId/history')
  @Roles('OWNER', 'ADMIN')
  history(@CurrentHousehold() ctx: HouseholdContext, @Param('billId', UuidParamPipe) billId: string) {
    return this.bills.history(ctx, billId);
  }

  @Post(':billId/payments')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  async recordPayment(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('billId', UuidParamPipe) billId: string,
    @Body(new ZodValidationPipe(CreateUtilityPaymentSchema)) body: unknown,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.payments.record(
      ctx,
      billId,
      body as CreateUtilityPaymentInput,
      idempotencyKey,
    );
    res.status(201);
    if (result.replayed) res.setHeader('Idempotent-Replay', 'true');
    return result.body;
  }
}
