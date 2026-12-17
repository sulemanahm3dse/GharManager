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
import { Throttle } from '@nestjs/throttler';
import { type Response } from 'express';
import {
  type CreateExpenseInput,
  CreateExpenseSchema,
  ExpenseExportQuerySchema,
  type ExpenseListQuery,
  ExpenseListQuerySchema,
  type ExpenseSummaryQuery,
  ExpenseSummaryQuerySchema,
  type UpdateExpenseInput,
  UpdateExpenseSchema,
  VoidExpenseSchema,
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
import { type ExpenseFilters } from '../repositories/expenses.repository';
import { ExpenseReportsService } from '../services/expense-reports.service';
import { ExpensesService } from '../services/expenses.service';

@Controller('households/:householdId/expenses')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class ExpensesController {
  constructor(
    private readonly expenses: ExpensesService,
    private readonly reports: ExpenseReportsService,
  ) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  list(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(ExpenseListQuerySchema)) query: unknown,
  ) {
    return this.expenses.list(ctx, query as ExpenseListQuery);
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  async create(
    @CurrentHousehold() ctx: HouseholdContext,
    @Body(new ZodValidationPipe(CreateExpenseSchema)) body: unknown,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.expenses.create(ctx, body as CreateExpenseInput, idempotencyKey);
    res.status(201);
    if (result.replayed) res.setHeader('Idempotent-Replay', 'true');
    return result.body;
  }

  @Get('summary')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  summary(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(ExpenseSummaryQuerySchema)) query: unknown,
  ) {
    return this.reports.summary(ctx, query as ExpenseSummaryQuery);
  }

  @Get('export.csv')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  @Throttle({ default: { limit: 6, ttl: 60 * 60 * 1000 } })
  async exportCsv(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(ExpenseExportQuerySchema)) query: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.reports.exportCsv(ctx, query as ExpenseFilters);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    return file.content;
  }

  @Get(':expenseId')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  get(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('expenseId', UuidParamPipe) expenseId: string,
  ) {
    return this.expenses.get(ctx, expenseId);
  }

  @Patch(':expenseId')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  update(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('expenseId', UuidParamPipe) expenseId: string,
    @Body(new ZodValidationPipe(UpdateExpenseSchema)) body: unknown,
  ) {
    return this.expenses.update(ctx, expenseId, body as UpdateExpenseInput);
  }

  @Post(':expenseId/void')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN')
  void(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('expenseId', UuidParamPipe) expenseId: string,
    @Body(new ZodValidationPipe(VoidExpenseSchema)) body: unknown,
  ) {
    return this.expenses.void(ctx, expenseId, (body as { reason: string }).reason);
  }

  @Get(':expenseId/history')
  @Roles('OWNER', 'ADMIN')
  history(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('expenseId', UuidParamPipe) expenseId: string,
  ) {
    return this.expenses.history(ctx, expenseId);
  }
}
