import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { type Response } from 'express';
import {
  type BudgetHistoryQuery,
  type BudgetMonthParam,
  BudgetHistoryQuerySchema,
  BudgetListQuerySchema,
  BudgetMonthParamSchema,
  BudgetSuggestionsQuerySchema,
  type UpsertBudgetInput,
  UpsertBudgetSchema,
} from '@gharmanager/shared';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import { type HouseholdContext } from '../../../common/context/household-context';
import { CurrentHousehold } from '../../../common/decorators/current-context.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { HouseholdGuard } from '../../../common/guards/household.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { BudgetsService } from '../services/budgets.service';

@Controller('households/:householdId/budgets')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class BudgetsController {
  constructor(private readonly budgets: BudgetsService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  list(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(BudgetListQuerySchema)) query: unknown,
  ) {
    return this.budgets.list(ctx, query as { from?: string; to?: string });
  }

  @Get('suggestions')
  @Roles('OWNER', 'ADMIN')
  suggestions(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(BudgetSuggestionsQuerySchema)) query: unknown,
  ) {
    return this.budgets.suggestions(ctx, (query as { month?: string }).month);
  }

  @Get('history')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  history(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(BudgetHistoryQuerySchema)) query: unknown,
  ) {
    return this.budgets.history(ctx, (query as BudgetHistoryQuery).months);
  }

  @Get(':month')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  get(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param(new ZodValidationPipe(BudgetMonthParamSchema)) params: unknown,
  ) {
    return this.budgets.get(ctx, (params as BudgetMonthParam).month);
  }

  @Put(':month')
  @Roles('OWNER', 'ADMIN')
  async upsert(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param(new ZodValidationPipe(BudgetMonthParamSchema)) params: unknown,
    @Body(new ZodValidationPipe(UpsertBudgetSchema)) body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.budgets.upsert(
      ctx,
      (params as BudgetMonthParam).month,
      body as UpsertBudgetInput,
    );
    res.status(result.created ? 201 : 200);
    return result.body;
  }

  @Post(':month/copy-from-previous')
  @HttpCode(201)
  @Roles('OWNER', 'ADMIN')
  copyFromPrevious(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param(new ZodValidationPipe(BudgetMonthParamSchema)) params: unknown,
  ) {
    return this.budgets.copyFromPrevious(ctx, (params as BudgetMonthParam).month);
  }

  @Delete(':month')
  @HttpCode(204)
  @Roles('OWNER', 'ADMIN')
  async remove(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param(new ZodValidationPipe(BudgetMonthParamSchema)) params: unknown,
  ) {
    await this.budgets.remove(ctx, (params as BudgetMonthParam).month);
  }
}
