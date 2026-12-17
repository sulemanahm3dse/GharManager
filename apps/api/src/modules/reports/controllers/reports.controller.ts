import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { type Response } from 'express';
import {
  BudgetPerformanceQuerySchema,
  ForecastQuerySchema,
  MonthlyReportQuerySchema,
  TrendsQuerySchema,
  UtilitiesReportQuerySchema,
  YearlyReportQuerySchema,
  type BudgetPerformanceQuery,
  type ForecastQuery,
  type MonthlyReportQuery,
  type TrendsQuery,
  type UtilitiesReportQuery,
  type YearlyReportQuery,
} from '@gharmanager/shared';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import { type HouseholdContext } from '../../../common/context/household-context';
import { CurrentHousehold } from '../../../common/decorators/current-context.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { HouseholdGuard } from '../../../common/guards/household.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { ReportsAnalyticsService } from '../services/reports-analytics.service';
import { ReportsPdfService } from '../services/reports-pdf.service';
import { ReportsService } from '../services/reports.service';

@Controller('households/:householdId/reports')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly analytics: ReportsAnalyticsService,
    private readonly pdf: ReportsPdfService,
  ) {}

  @Get('monthly')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  monthly(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(MonthlyReportQuerySchema)) query: unknown,
  ) {
    return this.reports.monthly(ctx, (query as MonthlyReportQuery).month);
  }

  @Get('utilities')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  utilities(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(UtilitiesReportQuerySchema)) query: unknown,
  ) {
    const q = query as UtilitiesReportQuery;
    return this.reports.utilities(ctx, q.from, q.to);
  }

  @Get('budget-performance')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  budgetPerformance(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(BudgetPerformanceQuerySchema)) query: unknown,
  ) {
    return this.reports.budgetPerformance(ctx, (query as BudgetPerformanceQuery).month);
  }

  @Get('forecast')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  forecast(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(ForecastQuerySchema)) query: unknown,
  ) {
    return this.reports.forecast(ctx, (query as ForecastQuery).month);
  }

  @Get('yearly')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  yearly(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(YearlyReportQuerySchema)) query: unknown,
  ) {
    return this.analytics.yearly(ctx, (query as YearlyReportQuery).year);
  }

  @Get('trends')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  trends(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(TrendsQuerySchema)) query: unknown,
  ) {
    const q = query as TrendsQuery;
    return this.analytics.trends(ctx, { months: q.months, groupBy: q.groupBy });
  }

  @Get('recurring-summary')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  recurringSummary(@CurrentHousehold() ctx: HouseholdContext) {
    return this.analytics.recurringSummary(ctx);
  }

  @Get('monthly.pdf')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  @Throttle({ default: { limit: 6, ttl: 60 * 60 * 1000 } })
  async monthlyPdf(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(MonthlyReportQuerySchema)) query: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.pdf.monthlyPdf(ctx, (query as MonthlyReportQuery).month);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    return file.content;
  }

  @Get('yearly.pdf')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  @Throttle({ default: { limit: 6, ttl: 60 * 60 * 1000 } })
  async yearlyPdf(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(YearlyReportQuerySchema)) query: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.pdf.yearlyPdf(ctx, (query as YearlyReportQuery).year);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    return file.content;
  }
}
