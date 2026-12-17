import { Injectable, OnModuleInit } from '@nestjs/common';
import pdfmake from 'pdfmake';
// pdfmake ships font descriptors as CJS next to the package.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Roboto = require('pdfmake/fonts/Roboto') as {
  Roboto: Record<string, string>;
};
import { AuditService } from '../../../common/audit/audit.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { monthlyReportDoc, yearlyReportDoc } from '../domain/pdf-docs';
import { ReportsAnalyticsService } from './reports-analytics.service';
import { ReportsService } from './reports.service';

@Injectable()
export class ReportsPdfService implements OnModuleInit {
  constructor(
    private readonly reports: ReportsService,
    private readonly analytics: ReportsAnalyticsService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    pdfmake.addFonts(Roboto);
    // Deny remote resource fetches from document definitions (A45 / security).
    pdfmake.setUrlAccessPolicy(() => false);
  }

  /** RPT-09 monthly */
  async monthlyPdf(ctx: HouseholdContext, month: string) {
    const report = await this.reports.monthly(ctx, month);
    const doc = monthlyReportDoc({
      month: report.month,
      generatedAt: report.generatedAt,
      summary: report.summary,
      budget: report.budget
        ? {
            totalAmount: report.budget.totalAmount,
            spentTotal: report.budget.spentTotal,
            remaining: report.budget.remaining,
            utilizationPct: report.budget.utilizationPct,
            status: report.budget.status,
          }
        : null,
      byCategory: report.byCategory.map((c) => ({
        name: c.name,
        amount: c.amount ?? '0.00',
        percentage: c.percentage ?? 0,
        count: c.count,
      })),
      byPayer: report.byPayer,
    });
    const buffer = await pdfmake.createPdf(doc).getBuffer();
    await this.audit.record({
      householdId: ctx.householdId,
      actorUserId: ctx.userId,
      action: 'DATA_EXPORTED',
      entityType: 'report_pdf',
      after: { format: 'pdf', type: 'monthly', month },
    });
    return {
      filename: `gharmanager-monthly-${month}.pdf`,
      content: Buffer.from(buffer),
    };
  }

  /** RPT-09 yearly */
  async yearlyPdf(ctx: HouseholdContext, year: number) {
    const report = await this.analytics.yearly(ctx, year);
    const doc = yearlyReportDoc({
      year: report.year,
      generatedAt: report.generatedAt,
      isPartialYear: report.isPartialYear,
      summary: report.summary,
      monthlySeries: report.monthlySeries,
      categoryByMonth: report.categoryByMonth.map((c) => ({
        name: c.name,
        yearTotal: c.yearTotal,
        percentage: c.percentage,
      })),
      budgetDiscipline: report.budgetDiscipline,
      utilities: report.utilities.map((u) => ({
        nickname: u.nickname,
        utilityType: u.utilityType,
        yearTotal: u.yearTotal,
        averageBill: u.averageBill,
        highestBill: u.highestBill,
      })),
      recurring: {
        totalMonthlyCommitment: report.recurring.totalMonthlyCommitment,
        confirmedThisYearTotal: report.recurring.confirmedThisYearTotal,
      },
      topExpenses: report.topExpenses,
    });
    const buffer = await pdfmake.createPdf(doc).getBuffer();
    await this.audit.record({
      householdId: ctx.householdId,
      actorUserId: ctx.userId,
      action: 'DATA_EXPORTED',
      entityType: 'report_pdf',
      after: { format: 'pdf', type: 'yearly', year },
    });
    return {
      filename: `gharmanager-yearly-${year}.pdf`,
      content: Buffer.from(buffer),
    };
  }
}
