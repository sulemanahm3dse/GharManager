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
  type CreateRecurringExpenseInput,
  CreateRecurringExpenseSchema,
  RecurringListQuerySchema,
  type UpdateRecurringExpenseInput,
  UpdateRecurringExpenseSchema,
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
import { type RuleStatus } from '../domain/recurrence';
import { RecurringRulesService } from '../services/recurring-rules.service';

@Controller('households/:householdId/recurring-expenses')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class RecurringExpensesController {
  constructor(private readonly rules: RecurringRulesService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  list(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(RecurringListQuerySchema)) query: unknown,
  ) {
    return this.rules.list(ctx, (query as { status?: RuleStatus }).status);
  }

  @Post()
  @Roles('OWNER', 'ADMIN')
  async create(
    @CurrentHousehold() ctx: HouseholdContext,
    @Body(new ZodValidationPipe(CreateRecurringExpenseSchema)) body: unknown,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.rules.create(
      ctx,
      body as CreateRecurringExpenseInput,
      idempotencyKey,
    );
    res.status(201);
    if (result.replayed) res.setHeader('Idempotent-Replay', 'true');
    return result.body;
  }

  @Get(':ruleId')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  get(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('ruleId', UuidParamPipe) ruleId: string,
  ) {
    return this.rules.get(ctx, ruleId);
  }

  @Patch(':ruleId')
  @Roles('OWNER', 'ADMIN')
  update(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('ruleId', UuidParamPipe) ruleId: string,
    @Body(new ZodValidationPipe(UpdateRecurringExpenseSchema)) body: unknown,
  ) {
    return this.rules.update(ctx, ruleId, body as UpdateRecurringExpenseInput);
  }

  @Post(':ruleId/pause')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN')
  pause(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('ruleId', UuidParamPipe) ruleId: string,
  ) {
    return this.rules.changeStatus(ctx, ruleId, 'pause');
  }

  @Post(':ruleId/resume')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN')
  resume(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('ruleId', UuidParamPipe) ruleId: string,
  ) {
    return this.rules.changeStatus(ctx, ruleId, 'resume');
  }

  @Post(':ruleId/end')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN')
  end(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('ruleId', UuidParamPipe) ruleId: string,
  ) {
    return this.rules.changeStatus(ctx, ruleId, 'end');
  }
}
