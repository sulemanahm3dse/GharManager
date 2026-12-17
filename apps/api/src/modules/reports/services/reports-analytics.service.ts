import { Injectable } from '@nestjs/common';
import {
  ErrorCodes,
  RISING_CATEGORY_MIN_MONTHLY,
  RISING_CATEGORY_MIN_PCT,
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
import { BudgetsRepository } from '../../budgets/repositories/budgets.repository';
import { ExpenseCategoriesRepository } from '../../catalog/repositories/expense-categories.repository';
import { fromCents, toCents } from '../../expenses/domain/expense-amount';
import { fromDbDate } from '../../expenses/domain/expense-date';
import { sharePercentages } from '../../expenses/domain/expense-report';
import { formatMoney } from '../../expenses/mappers/expense.mapper';
import { ExpensesRepository } from '../../expenses/repositories/expenses.repository';
import { RecurringExpensesRepository } from '../../recurring/repositories/recurring-expenses.repository';
import { RecurringOccurrencesRepository } from '../../recurring/repositories/recurring-occurrences.repository';
import { UtilityBillsRepository } from '../../utilities/repositories/utility-bills.repository';
import { monthlyEquivalent } from '../domain/recurring-equivalent';
import { monthOverMonthPct, movingAverage3, risingCategories } from '../domain/trends';

function yearBounds(year: number): { from: string; to: string; months: YearMonth[] } {
  const months: YearMonth[] = [];
  for (let m = 1; m <= 12; m++) {
    months.push(`${year}-${String(m).padStart(2, '0')}` as YearMonth);
  }
  return {
    from: `${year}-01-01`,
    to: `${year}-12-31`,
    months,
  };
}

@Injectable()
export class ReportsAnalyticsService {
  constructor(
    private readonly expenses: ExpensesRepository,
    private readonly categories: ExpenseCategoriesRepository,
    private readonly budgets: BudgetsRepository,
    private readonly bills: UtilityBillsRepository,
    private readonly rules: RecurringExpensesRepository,
    private readonly occurrences: RecurringOccurrencesRepository,
  ) {}

  /** RPT-02 */
  async yearly(ctx: HouseholdContext, year: number) {
    this.assertYear(year, ctx.today);
    const { from, to, months } = yearBounds(year);
    const currentYear = Number(yearMonthOf(ctx.today as never).slice(0, 4));
    const currentMonth = yearMonthOf(ctx.today as never);
    const isPartialYear = year === currentYear;
    const prev = yearBounds(year - 1);

    const [dailyCats, prevTotals, budgetRows, yearBills, confirmed, topExpenses, activeRules] =
      await Promise.all([
        this.expenses.sumByDateAndCategory(ctx.householdId, { status: 'ACTIVE', from, to }),
        this.expenses.totals(ctx.householdId, {
          status: 'ACTIVE',
          from: prev.from,
          to: prev.to,
        }),
        this.budgets.listWithCategories(ctx.householdId, months[0]!, months[11]!),
        this.bills.list(ctx.householdId, { from, to }, ctx.today, null, 2000),
        this.occurrences.list(ctx.householdId, { status: 'CONFIRMED', from, to }, 2000),
        this.expenses.list(ctx.householdId, { status: 'ACTIVE', from, to }, 'amount_desc', null, 10),
        this.rules.list(ctx.householdId, 'ACTIVE'),
      ]);

    const spentByMonth = new Map<string, bigint>();
    const matrix = new Map<string, Map<string, bigint>>(); // categoryId -> month -> cents
    const catTotals = new Map<string, bigint>();

    for (const row of dailyCats) {
      const month = yearMonthOf(fromDbDate(row.expenseDate));
      const cents = toCents(formatMoney(row.amount));
      spentByMonth.set(month, (spentByMonth.get(month) ?? 0n) + cents);
      if (!matrix.has(row.categoryId)) matrix.set(row.categoryId, new Map());
      const byMonth = matrix.get(row.categoryId)!;
      byMonth.set(month, (byMonth.get(month) ?? 0n) + cents);
      catTotals.set(row.categoryId, (catTotals.get(row.categoryId) ?? 0n) + cents);
    }

    const firstMonthWithData = months.find((m) => (spentByMonth.get(m) ?? 0n) > 0n) ?? null;
    const avgMonths = months.filter((m) => {
      if (isPartialYear && m >= currentMonth) return false;
      if (firstMonthWithData && m < firstMonthWithData) return false;
      return true;
    });

    const yearTotalCents = [...spentByMonth.values()].reduce((a, b) => a + b, 0n);
    const avgDenom = avgMonths.length || 1;
    const avgCents =
      avgMonths.reduce((s, m) => s + (spentByMonth.get(m) ?? 0n), 0n) / BigInt(avgDenom);

    let highest: { month: string; amount: string } | null = null;
    let lowest: { month: string; amount: string } | null = null;
    for (const m of avgMonths.length ? avgMonths : months) {
      const amt = fromCents(spentByMonth.get(m) ?? 0n);
      if (!highest || toCents(amt) > toCents(highest.amount)) highest = { month: m, amount: amt };
      if (!lowest || toCents(amt) < toCents(lowest.amount)) lowest = { month: m, amount: amt };
    }

    const prevTotal = formatMoney(prevTotals.sum);
    const yearTotal = fromCents(yearTotalCents);
    const changeVsPrev =
      prevTotals.count > 0 || toCents(prevTotal) > 0n
        ? {
            previousYearTotal: prevTotal,
            change: subtractMoney(yearTotal, prevTotal),
            changePct: (() => {
              const p = toCents(prevTotal);
              if (p === 0n) return null;
              return Number(((yearTotalCents - p) * 1000n) / p) / 10;
            })(),
          }
        : null;

    const budgetByMonth = new Map(
      budgetRows.map((b) => [yearMonthOf(fromDbDate(b.month)), b] as const),
    );

    const monthlySeries = months.map((m) => {
      const spent = fromCents(spentByMonth.get(m) ?? 0n);
      const budget = budgetByMonth.get(m);
      const budgetTotal = budget ? formatMoney(budget.totalAmount) : null;
      const overBudget =
        budgetTotal != null ? toCents(spent) > toCents(budgetTotal) : false;
      return {
        month: m,
        spent,
        budgetTotal,
        overBudget,
        metric: 'Spent' as const,
      };
    });

    const catIds = [...catTotals.keys()];
    const cats = await this.categories.listByIds(ctx.householdId, catIds);
    const names = new Map(cats.map((c) => [c.id, c.name]));
    const yearAmounts = catIds.map((id) => fromCents(catTotals.get(id) ?? 0n));
    const shares = sharePercentages(yearAmounts);

    const categoryByMonth = catIds.map((categoryId, i) => ({
      categoryId,
      name: names.get(categoryId) ?? 'Unknown',
      yearTotal: yearAmounts[i]!,
      percentage: shares[i]!,
      months: Object.fromEntries(
        months.map((m) => [m, fromCents(matrix.get(categoryId)?.get(m) ?? 0n)]),
      ),
      metric: 'Spent' as const,
    }));

    const monthsOverBudget = monthlySeries.filter((r) => r.overBudget).map((r) => r.month);
    const categoryOverCount = new Map<string, number>();
    for (const [month, budget] of budgetByMonth) {
      const spentMap = matrix;
      for (const line of budget.categories) {
        const limit = toCents(formatMoney(line.limitAmount));
        const spent = spentMap.get(line.categoryId)?.get(month) ?? 0n;
        if (spent > limit) {
          categoryOverCount.set(
            line.categoryId,
            (categoryOverCount.get(line.categoryId) ?? 0) + 1,
          );
        }
      }
    }
    const categoriesOftenOver = [...categoryOverCount.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([categoryId, monthsOver]) => ({
        categoryId,
        name: names.get(categoryId) ?? 'Unknown',
        monthsOver,
      }));

    type UtilAcc = {
      accountId: string;
      nickname: string;
      utilityType: string;
      billedByMonth: Record<string, string>;
      yearTotal: string;
      billCount: number;
      highestBill: string;
    };
    const utilMap = new Map<string, UtilAcc>();
    for (const bill of yearBills) {
      if (bill.status === 'VOID') continue;
      const month = yearMonthOf(fromDbDate(bill.dueDate));
      const billed = formatMoney(bill.amountDue);
      const row = utilMap.get(bill.utilityAccountId) ?? {
        accountId: bill.utilityAccountId,
        nickname: bill.account.nickname,
        utilityType: bill.account.utilityType,
        billedByMonth: Object.fromEntries(months.map((m) => [m, '0.00'])),
        yearTotal: '0.00',
        billCount: 0,
        highestBill: '0.00',
      };
      row.billedByMonth[month] = addMoney(row.billedByMonth[month] ?? '0.00', billed);
      row.yearTotal = addMoney(row.yearTotal, billed);
      row.billCount += 1;
      if (toCents(billed) > toCents(row.highestBill)) row.highestBill = billed;
      utilMap.set(bill.utilityAccountId, row);
    }

    const prevBills = await this.bills.list(
      ctx.householdId,
      { from: prev.from, to: prev.to },
      ctx.today,
      null,
      2000,
    );
    const prevByAccount = new Map<string, string>();
    for (const bill of prevBills) {
      if (bill.status === 'VOID') continue;
      prevByAccount.set(
        bill.utilityAccountId,
        addMoney(prevByAccount.get(bill.utilityAccountId) ?? '0.00', formatMoney(bill.amountDue)),
      );
    }

    const utilities = [...utilMap.values()].map((a) => {
      const prevTotal = prevByAccount.get(a.accountId) ?? '0.00';
      return {
        ...a,
        averageBill:
          a.billCount > 0
            ? fromCents(toCents(a.yearTotal) / BigInt(a.billCount))
            : '0.00',
        changeVsPreviousYear: subtractMoney(a.yearTotal, prevTotal),
        metric: 'Billed' as const,
      };
    });

    const confirmedByRule = new Map<string, string>();
    for (const o of confirmed) {
      confirmedByRule.set(
        o.recurringExpenseId,
        addMoney(confirmedByRule.get(o.recurringExpenseId) ?? '0.00', formatMoney(o.plannedAmount)),
      );
    }
    let commitmentTotal = '0.00';
    const recurring = activeRules.map((r) => {
      const equiv = monthlyEquivalent(formatMoney(r.amount), r.frequency, r.intervalCount);
      commitmentTotal = addMoney(commitmentTotal, equiv);
      return {
        ruleId: r.id,
        name: r.name,
        amount: formatMoney(r.amount),
        frequency: r.frequency,
        intervalCount: r.intervalCount,
        monthlyEquivalent: equiv,
        confirmedThisYear: confirmedByRule.get(r.id) ?? '0.00',
      };
    });

    return {
      year,
      generatedAt: new Date().toISOString(),
      isPartialYear,
      currency: 'PKR',
      summary: {
        yearTotal,
        averagePerMonth: fromCents(avgCents),
        averageMonthCount: avgMonths.length,
        highestMonth: highest,
        lowestMonth: lowest,
        changeVsPreviousYear: changeVsPrev,
        metric: 'Spent' as const,
      },
      monthlySeries,
      categoryByMonth,
      budgetDiscipline: {
        monthsOverBudget,
        categoriesOftenOver,
      },
      utilities,
      recurring: {
        rules: recurring,
        totalMonthlyCommitment: commitmentTotal,
        confirmedThisYearTotal: [...confirmedByRule.values()].reduce(
          (s, a) => addMoney(s, a),
          '0.00',
        ),
      },
      topExpenses: topExpenses.map((e) => ({
        id: e.id,
        expenseDate: fromDbDate(e.expenseDate),
        amount: formatMoney(e.amount),
        description: e.description,
        categoryId: e.categoryId,
        categoryName: e.category?.name ?? null,
        metric: 'Spent' as const,
      })),
    };
  }

  /** RPT-03 */
  async trends(
    ctx: HouseholdContext,
    opts: { months: number; groupBy: 'category' | 'total' },
  ) {
    const current = yearMonthOf(ctx.today as never);
    const lastComplete = addMonths(current, -1);
    const monthKeys: YearMonth[] = [];
    for (let i = opts.months - 1; i >= 0; i--) {
      monthKeys.push(addMonths(lastComplete, -i));
    }
    const from = startOfMonth(monthKeys[0]!);
    const to = endOfMonth(monthKeys[monthKeys.length - 1]!);

    const daily = await this.expenses.sumByDateAndCategory(ctx.householdId, {
      status: 'ACTIVE',
      from,
      to,
    });

    const totalByMonth = new Map<string, bigint>();
    const byCatMonth = new Map<string, Map<string, bigint>>();
    for (const row of daily) {
      const month = yearMonthOf(fromDbDate(row.expenseDate));
      const cents = toCents(formatMoney(row.amount));
      totalByMonth.set(month, (totalByMonth.get(month) ?? 0n) + cents);
      if (!byCatMonth.has(row.categoryId)) byCatMonth.set(row.categoryId, new Map());
      const m = byCatMonth.get(row.categoryId)!;
      m.set(month, (m.get(month) ?? 0n) + cents);
    }

    const totals = monthKeys.map((m) => fromCents(totalByMonth.get(m) ?? 0n));
    const mom = totals.map((amt, i) =>
      i === 0 ? null : monthOverMonthPct(totals[i - 1]!, amt),
    );

    const catIds = [...byCatMonth.keys()];
    const cats = await this.categories.listByIds(ctx.householdId, catIds);
    const names = new Map(cats.map((c) => [c.id, c.name]));

    const seriesByCategory = new Map<string, string[]>();
    for (const id of catIds) {
      seriesByCategory.set(
        id,
        monthKeys.map((m) => fromCents(byCatMonth.get(id)?.get(m) ?? 0n)),
      );
    }

    const rising = risingCategories({
      months: monthKeys,
      seriesByCategory,
      names,
      minPct: RISING_CATEGORY_MIN_PCT,
      minMonthly: RISING_CATEGORY_MIN_MONTHLY,
    });

    return {
      from: monthKeys[0],
      to: monthKeys[monthKeys.length - 1],
      generatedAt: new Date().toISOString(),
      groupBy: opts.groupBy,
      metric: 'Spent' as const,
      series: {
        months: monthKeys,
        totals,
        movingAverage3: movingAverage3(totals),
        monthOverMonthPct: mom,
      },
      categories:
        opts.groupBy === 'category'
          ? catIds.map((categoryId) => ({
              categoryId,
              name: names.get(categoryId) ?? 'Unknown',
              amounts: seriesByCategory.get(categoryId) ?? monthKeys.map(() => '0.00'),
            }))
          : [],
      risingCategories: rising,
    };
  }

  /** RPT-06 */
  async recurringSummary(ctx: HouseholdContext) {
    const currentYear = Number(yearMonthOf(ctx.today as never).slice(0, 4));
    const { from, to } = yearBounds(currentYear);
    const [rules, confirmed] = await Promise.all([
      this.rules.list(ctx.householdId, 'ACTIVE'),
      this.occurrences.list(ctx.householdId, { status: 'CONFIRMED', from, to }, 2000),
    ]);

    const ruleIds = rules.map((r) => r.id);
    const nextPlanned = await this.occurrences.listPlannedForRules(
      ctx.householdId,
      ruleIds,
      ctx.today,
    );
    const nextByRule = new Map<string, { date: string; amount: string }>();
    for (const o of nextPlanned) {
      if (nextByRule.has(o.recurringExpenseId)) continue;
      nextByRule.set(o.recurringExpenseId, {
        date: fromDbDate(o.scheduledDate),
        amount: formatMoney(o.plannedAmount),
      });
    }

    const confirmedByRule = new Map<string, { total: string; count: number }>();
    for (const o of confirmed) {
      const cur = confirmedByRule.get(o.recurringExpenseId) ?? { total: '0.00', count: 0 };
      cur.total = addMoney(cur.total, formatMoney(o.plannedAmount));
      cur.count += 1;
      confirmedByRule.set(o.recurringExpenseId, cur);
    }

    let totalMonthlyCommitment = '0.00';
    const data = rules.map((r) => {
      const equiv = monthlyEquivalent(formatMoney(r.amount), r.frequency, r.intervalCount);
      totalMonthlyCommitment = addMoney(totalMonthlyCommitment, equiv);
      const conf = confirmedByRule.get(r.id);
      const next = nextByRule.get(r.id) ?? null;
      return {
        ruleId: r.id,
        name: r.name,
        amount: formatMoney(r.amount),
        frequency: r.frequency,
        intervalCount: r.intervalCount,
        monthlyEquivalent: equiv,
        nextOccurrence: next,
        confirmedThisYear: conf?.total ?? '0.00',
        confirmedCountThisYear: conf?.count ?? 0,
      };
    });

    return {
      generatedAt: new Date().toISOString(),
      year: currentYear,
      totalMonthlyCommitment,
      metric: 'Planned' as const,
      data,
    };
  }

  private assertYear(year: number, today: string) {
    const currentYear = Number(yearMonthOf(today as never).slice(0, 4));
    if (year < 2000 || year > currentYear) {
      throw new DomainError(ErrorCodes.YEAR_OUT_OF_RANGE, 'Year is out of range', 422, {
        year,
        min: 2000,
        max: currentYear,
      });
    }
  }
}
