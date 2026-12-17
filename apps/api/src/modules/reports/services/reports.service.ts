import { Injectable } from '@nestjs/common';
import {
  ErrorCodes,
  MAX_FORECAST_MONTHS_AHEAD,
  type YearMonth,
  addMoney,
  addMonths,
  endOfMonth,
  startOfMonth,
  subtractMoney,
  yearMonthOf,
} from '@gharmanager/shared';
import { type HouseholdContext } from '../../../common/context/household-context';
import { DomainError } from '../../../common/errors/domain-error';
import { BudgetsService } from '../../budgets/services/budgets.service';
import { ExpenseCategoriesRepository } from '../../catalog/repositories/expense-categories.repository';
import { toCents } from '../../expenses/domain/expense-amount';
import { fromDbDate } from '../../expenses/domain/expense-date';
import { sharePercentages } from '../../expenses/domain/expense-report';
import { formatMoney } from '../../expenses/mappers/expense.mapper';
import { ExpensesRepository } from '../../expenses/repositories/expenses.repository';
import { RecurringOccurrencesRepository } from '../../recurring/repositories/recurring-occurrences.repository';
import { outstandingAsOf } from '../../utilities/domain/payable';
import { billTerms } from '../../utilities/mappers/utility.mapper';
import { UtilityAccountsRepository } from '../../utilities/repositories/utility-accounts.repository';
import { UtilityBillsRepository } from '../../utilities/repositories/utility-bills.repository';
import {
  FORECAST_MIN_HISTORY_MONTHS,
  FORECAST_TRAILING_MONTHS,
  assembleForecast,
  averageCents,
} from '../domain/forecast';

const FORECAST_VARIABLE_SOURCES = ['MANUAL', 'GROCERY_TRIP', 'MAINTENANCE'] as const;

@Injectable()
export class ReportsService {
  constructor(
    private readonly expenses: ExpensesRepository,
    private readonly categories: ExpenseCategoriesRepository,
    private readonly budgets: BudgetsService,
    private readonly bills: UtilityBillsRepository,
    private readonly accounts: UtilityAccountsRepository,
    private readonly occurrences: RecurringOccurrencesRepository,
  ) {}

  /** RPT-01 */
  async monthly(ctx: HouseholdContext, month: string) {
    this.assertReportMonth(month, ctx.today);
    const from = startOfMonth(month as YearMonth);
    const to = endOfMonth(month as YearMonth);
    const [byCategory, byMember, totals, budget] = await Promise.all([
      this.expenses.sumBy(ctx.householdId, { status: 'ACTIVE', from, to }, 'categoryId'),
      this.expenses.sumBy(ctx.householdId, { status: 'ACTIVE', from, to }, 'paidByMemberId'),
      this.expenses.totals(ctx.householdId, { status: 'ACTIVE', from, to }),
      this.budgets.viewForMonth(ctx, month),
    ]);

    const catIds = byCategory
      .map((r) => r.key)
      .filter((k): k is string => typeof k === 'string');
    const cats = await this.categories.listByIds(ctx.householdId, catIds);
    const names = new Map(cats.map((c) => [c.id, c.name]));
    const catAmounts = byCategory.map((r) => formatMoney(r.amount));
    const catPct = sharePercentages(catAmounts);

    return {
      month,
      generatedAt: new Date().toISOString(),
      currency: 'PKR',
      summary: {
        spentTotal: formatMoney(totals.sum),
        expenseCount: totals.count,
        metric: 'Spent' as const,
      },
      budget: budget
        ? {
            totalAmount: budget.totalAmount,
            spentTotal: budget.spentTotal,
            remaining: budget.remaining,
            utilizationPct: budget.utilizationPct,
            status: budget.status,
            metric: 'Spent' as const,
          }
        : null,
      byCategory: byCategory.map((r, i) => ({
        categoryId: typeof r.key === 'string' ? r.key : null,
        name: typeof r.key === 'string' ? (names.get(r.key) ?? 'Unknown') : 'Uncategorized',
        amount: catAmounts[i],
        count: r.count,
        percentage: catPct[i],
        metric: 'Spent' as const,
      })),
      byPayer: byMember.map((r) => ({
        memberId: typeof r.key === 'string' ? r.key : null,
        amount: formatMoney(r.amount),
        count: r.count,
        metric: 'Spent' as const,
      })),
    };
  }

  /** RPT-04 */
  async utilities(ctx: HouseholdContext, from: string, to: string) {
    const bills = await this.bills.list(
      ctx.householdId,
      { from, to },
      ctx.today,
      null,
      500,
    );

    type AccRow = {
      accountId: string;
      nickname: string;
      utilityType: string;
      billed: string;
      paid: string;
      outstanding: string;
      billCount: number;
    };
    const byAccount = new Map<string, AccRow>();

    for (const bill of bills) {
      if (bill.status === 'VOID') continue;
      const terms = billTerms(bill);
      const billed = formatMoney(bill.amountDue);
      const paid = formatMoney(bill.paidAmount);
      const outstanding = outstandingAsOf(terms, paid, bill.status, ctx.today);
      const key = bill.utilityAccountId;
      const existing = byAccount.get(key) ?? {
        accountId: key,
        nickname: bill.account.nickname,
        utilityType: bill.account.utilityType,
        billed: '0.00',
        paid: '0.00',
        outstanding: '0.00',
        billCount: 0,
      };
      existing.billed = addMoney(existing.billed, billed);
      existing.paid = addMoney(existing.paid, paid);
      existing.outstanding = addMoney(existing.outstanding, outstanding);
      existing.billCount += 1;
      byAccount.set(key, existing);
    }

    const accounts = [...byAccount.values()];
    const totals = accounts.reduce(
      (acc, a) => ({
        billed: addMoney(acc.billed, a.billed),
        paid: addMoney(acc.paid, a.paid),
        outstanding: addMoney(acc.outstanding, a.outstanding),
      }),
      { billed: '0.00', paid: '0.00', outstanding: '0.00' },
    );

    return {
      from,
      to,
      generatedAt: new Date().toISOString(),
      totals: {
        billed: totals.billed,
        paid: totals.paid,
        outstanding: totals.outstanding,
        metrics: { billed: 'Billed', paid: 'Spent', outstanding: 'Outstanding' },
      },
      accounts: accounts.map((a) => ({
        ...a,
        metrics: { billed: 'Billed', paid: 'Spent', outstanding: 'Outstanding' },
      })),
    };
  }

  /** RPT-05 */
  async budgetPerformance(ctx: HouseholdContext, month: string) {
    this.assertReportMonth(month, ctx.today);
    const view = await this.budgets.viewForMonth(ctx, month);
    if (!view) {
      return {
        month,
        exists: false,
        utilizationPct: null,
        status: null,
        committedBills: null,
        plannedRecurring: null,
        projectedMonthEnd: null,
        projectedVsBudget: null,
        categories: [],
      };
    }

    const monthEnd = endOfMonth(month as YearMonth);
    const monthStart = startOfMonth(month as YearMonth);
    const [openBills, planned] = await Promise.all([
      this.bills.listOpenBills(ctx.householdId),
      this.occurrences.listPlannedUntil(ctx.householdId, monthEnd, 500),
    ]);

    let committedBills = '0.00';
    for (const bill of openBills) {
      const due = fromDbDate(bill.dueDate);
      if (due > monthEnd) continue;
      const outstanding = outstandingAsOf(
        billTerms(bill),
        formatMoney(bill.paidAmount),
        bill.status,
        ctx.today,
      );
      committedBills = addMoney(committedBills, outstanding);
    }

    let plannedRecurring = '0.00';
    for (const row of planned) {
      const scheduled = fromDbDate(row.scheduledDate);
      if (scheduled < monthStart || scheduled > monthEnd) continue;
      plannedRecurring = addMoney(plannedRecurring, formatMoney(row.plannedAmount));
    }

    const currentMonth = yearMonthOf(ctx.today as never);
    const project = month >= currentMonth;
    const projectedMonthEnd = project
      ? addMoney(addMoney(view.spentTotal, committedBills), plannedRecurring)
      : null;
    const projectedVsBudget =
      projectedMonthEnd !== null ? subtractMoney(view.totalAmount, projectedMonthEnd) : null;

    return {
      month,
      exists: true,
      totalAmount: view.totalAmount,
      spentTotal: view.spentTotal,
      remaining: view.remaining,
      utilizationPct: view.utilizationPct,
      status: view.status,
      elapsedFraction: view.elapsedFraction,
      committedBills,
      plannedRecurring,
      projectedMonthEnd,
      projectedVsBudget,
      metrics: {
        spentTotal: 'Spent',
        committedBills: 'Outstanding',
        plannedRecurring: 'Planned',
        projectedMonthEnd: 'Projected',
        projectedVsBudget: 'Projected',
      },
      categories: view.categories.map((c) => ({
        categoryId: c.categoryId,
        name: c.name,
        limit: c.limit,
        spent: c.spent,
        utilizationPct: c.utilizationPct,
        status: c.status,
      })),
    };
  }

  /** RPT-07 */
  async forecast(ctx: HouseholdContext, month?: string) {
    const current = yearMonthOf(ctx.today as never);
    const target = (month ?? addMonths(current, 1)) as YearMonth;
    this.assertForecastMonth(target, ctx.today);

    const monthStart = startOfMonth(target);
    const monthEnd = endOfMonth(target);
    const lastComplete = addMonths(current, -1);
    const trailFrom = addMonths(lastComplete, -(FORECAST_TRAILING_MONTHS - 1));
    const trailMonths: YearMonth[] = [];
    for (let i = 0; i < FORECAST_TRAILING_MONTHS; i++) {
      trailMonths.push(addMonths(trailFrom, i));
    }

    const [openBills, planned, dueInTarget, accounts, budget] = await Promise.all([
      this.bills.listOpenBills(ctx.householdId),
      this.occurrences.listPlannedUntil(ctx.householdId, monthEnd, 500),
      this.bills.listDueBetween(ctx.householdId, monthStart, monthEnd),
      this.accounts.list(ctx.householdId, { includeArchived: false }),
      this.budgets.viewForMonth(ctx, target),
    ]);

    let carriedOverCents = 0n;
    let knownBillsCents = 0n;
    for (const bill of openBills) {
      const due = fromDbDate(bill.dueDate);
      if (due > monthEnd) continue;
      const outstanding = outstandingAsOf(
        billTerms(bill),
        formatMoney(bill.paidAmount),
        bill.status,
        ctx.today,
      );
      const cents = toCents(outstanding);
      if (cents <= 0n) continue;
      if (due < monthStart) carriedOverCents += cents;
      else knownBillsCents += cents;
    }

    let plannedRecurringCents = 0n;
    for (const row of planned) {
      const scheduled = fromDbDate(row.scheduledDate);
      if (scheduled < monthStart || scheduled > monthEnd) continue;
      plannedRecurringCents += toCents(formatMoney(row.plannedAmount));
    }

    const accountsWithBillInTarget = new Set(dueInTarget.map((b) => b.utilityAccountId));
    let expectedBillsCents = 0n;
    const unknown: string[] = [];
    for (const account of accounts) {
      if (accountsWithBillInTarget.has(account.id)) continue;
      const recent = await this.bills.listRecentForAccount(ctx.householdId, account.id, 3);
      if (recent.length < 3) {
        unknown.push(account.id);
        continue;
      }
      const sum = recent.reduce((s, b) => s + toCents(formatMoney(b.amountDue)), 0n);
      expectedBillsCents += averageCents(sum, 3);
    }

    const historyMonthsWithSpend = new Set<string>();
    const variableMonthTotalsCents: bigint[] = [];
    const categoryTotals = new Map<string, bigint>();

    for (const m of trailMonths) {
      const from = startOfMonth(m);
      const to = endOfMonth(m);
      const [byCategory, anySpend] = await Promise.all([
        this.expenses.sumBy(
          ctx.householdId,
          {
            status: 'ACTIVE',
            from,
            to,
            sourceTypes: [...FORECAST_VARIABLE_SOURCES],
          },
          'categoryId',
        ),
        this.expenses.totals(ctx.householdId, { status: 'ACTIVE', from, to }),
      ]);
      if (anySpend.count > 0) historyMonthsWithSpend.add(m);

      let monthVar = 0n;
      for (const row of byCategory) {
        if (typeof row.key !== 'string' || row.amount == null) continue;
        const cents = toCents(formatMoney(row.amount));
        monthVar += cents;
        categoryTotals.set(row.key, (categoryTotals.get(row.key) ?? 0n) + cents);
      }
      variableMonthTotalsCents.push(monthVar);
    }

    const includeVariable = historyMonthsWithSpend.size >= FORECAST_MIN_HISTORY_MONTHS;
    let variable: { categoryId: string; name: string; amountCents: bigint }[] = [];
    if (includeVariable) {
      const catIds = [...categoryTotals.keys()];
      const cats = await this.categories.listByIds(ctx.householdId, catIds);
      const names = new Map(cats.map((c) => [c.id, c.name]));
      variable = catIds
        .map((categoryId) => ({
          categoryId,
          name: names.get(categoryId) ?? 'Unknown',
          amountCents: averageCents(categoryTotals.get(categoryId) ?? 0n, FORECAST_TRAILING_MONTHS),
        }))
        .filter((v) => v.amountCents > 0n)
        .sort((a, b) => (a.amountCents === b.amountCents ? 0 : a.amountCents > b.amountCents ? -1 : 1));
    }

    const assembled = assembleForecast({
      carriedOverCents,
      knownBillsCents,
      plannedRecurringCents,
      expectedBillsCents,
      variable,
      variableMonthTotalsCents,
      includeVariable,
    });

    const budgetBlock = budget
      ? {
          total: budget.effectiveTotal ?? budget.totalAmount,
          difference: subtractMoney(budget.effectiveTotal ?? budget.totalAmount, assembled.estimate),
        }
      : null;

    return {
      month: target,
      generatedAt: new Date().toISOString(),
      metric: 'Projected' as const,
      ...assembled,
      unknown,
      notice: includeVariable
        ? null
        : 'Not enough complete-month history for variable estimates; showing known obligations only.',
      budget: budgetBlock,
      metrics: {
        estimate: 'Projected',
        low: 'Projected',
        high: 'Projected',
        carriedOver: 'Projected',
        knownBills: 'Projected',
        plannedRecurring: 'Projected',
        expectedBills: 'Projected',
        variable: 'Projected',
      },
    };
  }

  private assertReportMonth(month: string, today: string) {
    const current = yearMonthOf(today as never);
    if (month > current || month < '2000-01') {
      throw new DomainError(ErrorCodes.MONTH_OUT_OF_RANGE, 'Month is out of range', 422, {
        month,
      });
    }
  }

  private assertForecastMonth(month: string, today: string) {
    const current = yearMonthOf(today as never);
    const max = addMonths(current, MAX_FORECAST_MONTHS_AHEAD);
    if (month < current || month > max) {
      throw new DomainError(ErrorCodes.MONTH_OUT_OF_RANGE, 'Forecast month is out of range', 422, {
        month,
        min: current,
        max,
      });
    }
  }
}
