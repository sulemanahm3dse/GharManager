import { Injectable, Logger } from '@nestjs/common';
import {
  type DashboardWidgetKey,
  type DateOnly,
  addMoney,
  startOfMonth,
  yearMonthOf,
} from '@gharmanager/shared';
import { ClockService } from '../../../common/clock/clock.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { PrismaService } from '../../../common/db/prisma.service';
import { BudgetsService } from '../../budgets/services/budgets.service';
import { statusRank } from '../../budgets/domain/budget-math';
import { ExpenseCategoriesRepository } from '../../catalog/repositories/expense-categories.repository';
import { addDays, fromDbDate, toDbDate } from '../../expenses/domain/expense-date';
import { fromCents, toCents } from '../../expenses/domain/expense-amount';
import { sharePercentages } from '../../expenses/domain/expense-report';
import { formatMoney, toExpenseDto } from '../../expenses/mappers/expense.mapper';
import { ExpensesRepository } from '../../expenses/repositories/expenses.repository';
import { RecurringOccurrencesService } from '../../recurring/services/recurring-occurrences.service';
import { isBillOverdue } from '../../utilities/domain/bill-status';
import { outstandingAsOf } from '../../utilities/domain/payable';
import { billTerms, toBillDto } from '../../utilities/mappers/utility.mapper';
import { NotificationsService } from '../../notifications/services/notifications.service';
import { CalendarService } from '../../reminders/services/calendar.service';
import { UtilityBillsRepository } from '../../utilities/repositories/utility-bills.repository';
import {
  type AmountGroup,
  BUDGET_TOP_CATEGORIES,
  CATEGORY_BREAKDOWN_TOP,
  MAINTENANCE_WIDGET_AHEAD_DAYS,
  NEEDS_CONFIRMATION_AHEAD_DAYS,
  NEEDS_CONFIRMATION_SHOWN,
  RECENT_TRANSACTIONS,
  SHIPPED_WIDGETS,
  UPCOMING_BILLS_AHEAD_DAYS,
  WIDGET_CONCURRENCY,
  WIDGET_METRICS,
  WIDGET_TIMEOUT_MS,
  type WidgetResult,
  changePct,
  mapWithConcurrency,
  memo,
  previousMonthSpan,
  topWithOther,
  withTimeout,
} from '../domain/dashboard-widgets';

type Shared = {
  monthByCategory: () => Promise<AmountGroup[]>;
  budget: () => ReturnType<BudgetsService['viewForMonth']>;
  openBills: () => ReturnType<UtilityBillsRepository['listOpenBills']>;
};

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(
    private readonly expenses: ExpensesRepository,
    private readonly categories: ExpenseCategoriesRepository,
    private readonly budgets: BudgetsService,
    private readonly occurrences: RecurringOccurrencesService,
    private readonly bills: UtilityBillsRepository,
    private readonly notifications: NotificationsService,
    private readonly calendar: CalendarService,
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  /** DSH-01: widgets fail independently; the request itself never fails because of one. */
  async build(ctx: HouseholdContext, keys?: DashboardWidgetKey[]) {
    const requested = [...new Set(keys ?? SHIPPED_WIDGETS)];
    const month = yearMonthOf(ctx.today as DateOnly);
    const shared: Shared = {
      monthByCategory: memo(() => this.monthByCategory(ctx)),
      budget: memo(() => this.budgets.viewForMonth(ctx, month)),
      openBills: memo(() => this.bills.listOpenBills(ctx.householdId)),
    };

    const results = await mapWithConcurrency(requested, WIDGET_CONCURRENCY, (key) =>
      this.run(ctx, key, shared),
    );
    return {
      generatedAt: this.clock.now().toISOString(),
      today: ctx.today,
      widgets: Object.fromEntries(requested.map((key, i) => [key, results[i]])),
    };
  }

  private async run(ctx: HouseholdContext, key: DashboardWidgetKey, shared: Shared): Promise<WidgetResult> {
    const metric = WIDGET_METRICS[key];
    const compute = this.widget(ctx, key, shared);
    if (!compute) return { status: 'ok', metric, data: { available: false } };
    try {
      return { status: 'ok', metric, data: await withTimeout(compute(), WIDGET_TIMEOUT_MS) };
    } catch (err) {
      this.logger.warn(
        `Dashboard widget ${key} failed for household ${ctx.householdId}: ${(err as Error).message}`,
      );
      return { status: 'error', metric };
    }
  }

  private widget(
    ctx: HouseholdContext,
    key: DashboardWidgetKey,
    shared: Shared,
  ): (() => Promise<unknown>) | null {
    switch (key) {
      case 'spentThisMonth':
        return () => this.spentThisMonth(ctx, shared);
      case 'categoryBreakdown':
        return () => this.categoryBreakdown(ctx, shared);
      case 'monthOverMonth':
        return () => this.monthOverMonth(ctx, shared);
      case 'budget':
        return () => this.budget(ctx, shared);
      case 'needsConfirmation':
        return () =>
          this.occurrences.needsConfirmation(
            ctx,
            NEEDS_CONFIRMATION_AHEAD_DAYS,
            NEEDS_CONFIRMATION_SHOWN,
          );
      case 'recentTransactions':
        return () => this.recentTransactions(ctx);
      case 'upcomingBills':
        return () => this.upcomingBills(ctx, shared);
      case 'outstandingTotal':
        return () => this.outstandingTotal(ctx, shared);
      case 'attention':
        return () => this.attention(ctx, shared);
      case 'unreadNotifications':
        return () => this.unreadNotifications(ctx);
      case 'groceries':
        return () => this.groceriesWidget(ctx);
      case 'maintenance':
        return () => this.maintenanceWidget(ctx);
      case 'upcomingReminders':
        return () => this.upcomingRemindersWidget(ctx);
    }
  }

  private async groceriesWidget(ctx: HouseholdContext) {
    const openLists = await this.prisma.shoppingList.findMany({
      where: { householdId: ctx.householdId, status: 'OPEN' },
      include: { items: { select: { isPurchased: true } } },
    });
    let itemsRemaining = 0;
    for (const list of openLists) {
      itemsRemaining += list.items.filter((i) => !i.isPurchased).length;
    }

    const monthStart = this.monthStart(ctx);
    const tripSum = await this.prisma.expense.aggregate({
      where: {
        householdId: ctx.householdId,
        status: 'ACTIVE',
        sourceType: 'GROCERY_TRIP',
        expenseDate: { gte: toDbDate(monthStart), lte: toDbDate(ctx.today) },
      },
      _sum: { amount: true },
      _count: true,
    });

    return {
      openListCount: openLists.length,
      itemsRemaining,
      tripCountThisMonth: tripSum._count,
      tripTotalThisMonth: formatMoney(tripSum._sum.amount),
    };
  }

  private async maintenanceWidget(ctx: HouseholdContext) {
    const until = addDays(ctx.today, MAINTENANCE_WIDGET_AHEAD_DAYS);
    const tasks = await this.prisma.maintenanceTask.findMany({
      where: {
        householdId: ctx.householdId,
        status: 'PENDING',
        dueDate: { lte: toDbDate(until) },
      },
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
      take: 20,
    });
    return {
      data: tasks.map((t) => {
        const dueDate = fromDbDate(t.dueDate);
        return {
          id: t.id,
          title: t.title,
          category: t.category,
          dueDate,
          estimatedCost: t.estimatedCost != null ? formatMoney(t.estimatedCost) : null,
          isOverdue: dueDate < ctx.today,
        };
      }),
    };
  }

  private async upcomingRemindersWidget(ctx: HouseholdContext) {
    const { data } = await this.calendar.upcomingWeek(ctx);
    return { data };
  }

  private async unreadNotifications(ctx: HouseholdContext) {
    const { count } = await this.notifications.unreadCount(ctx.userId, ctx.householdId);
    return { count };
  }

  private async monthByCategory(ctx: HouseholdContext): Promise<AmountGroup[]> {
    const rows = await this.expenses.sumBy(
      ctx.householdId,
      { status: 'ACTIVE', from: this.monthStart(ctx), to: ctx.today },
      'categoryId',
    );
    return rows
      .filter((r): r is typeof r & { key: string } => typeof r.key === 'string')
      .map((r) => ({ key: r.key, amountCents: toCents(formatMoney(r.amount)), count: r.count }));
  }

  private async spentThisMonth(ctx: HouseholdContext, shared: Shared) {
    const groups = await shared.monthByCategory();
    return {
      month: yearMonthOf(ctx.today as DateOnly),
      from: this.monthStart(ctx),
      to: ctx.today,
      total: fromCents(groups.reduce((sum, g) => sum + g.amountCents, 0n)),
      count: groups.reduce((sum, g) => sum + g.count, 0),
    };
  }

  private async categoryBreakdown(ctx: HouseholdContext, shared: Shared) {
    const groups = topWithOther(await shared.monthByCategory(), CATEGORY_BREAKDOWN_TOP);
    const ids = groups.map((g) => g.key).filter((k): k is string => k !== null);
    const categories = await this.categories.listByIds(ctx.householdId, ids);
    const names = new Map(categories.map((c) => [c.id, c]));
    const amounts = groups.map((g) => fromCents(g.amountCents));
    const percentages = sharePercentages(amounts);

    return {
      month: yearMonthOf(ctx.today as DateOnly),
      total: fromCents(groups.reduce((sum, g) => sum + g.amountCents, 0n)),
      groups: groups.map((g, i) => {
        const category = g.key ? names.get(g.key) : undefined;
        return {
          categoryId: g.key,
          name: g.key === null ? 'Other' : (category?.name ?? 'Unknown'),
          color: category?.color ?? null,
          archived: category ? category.archivedAt !== null : false,
          amount: amounts[i],
          count: g.count,
          percentage: percentages[i],
        };
      }),
    };
  }

  private async monthOverMonth(ctx: HouseholdContext, shared: Shared) {
    const previousSpan = previousMonthSpan(ctx.today);
    const [groups, previous] = await Promise.all([
      shared.monthByCategory(),
      this.expenses.totals(ctx.householdId, { status: 'ACTIVE', ...previousSpan }),
    ]);
    const currentCents = groups.reduce((sum, g) => sum + g.amountCents, 0n);
    const previousCents = toCents(formatMoney(previous.sum));
    return {
      current: { from: this.monthStart(ctx), to: ctx.today, amount: fromCents(currentCents) },
      previous: { ...previousSpan, amount: fromCents(previousCents) },
      change: fromCents(currentCents - previousCents),
      changePct: changePct(currentCents, previousCents),
    };
  }

  private async budget(ctx: HouseholdContext, shared: Shared) {
    const view = await shared.budget();
    if (!view) return { exists: false, month: yearMonthOf(ctx.today as DateOnly) };
    const topCategories = [...view.categories]
      .sort((a, b) => (b.utilizationPct ?? -1) - (a.utilizationPct ?? -1))
      .slice(0, BUDGET_TOP_CATEGORIES);
    return {
      exists: true,
      month: view.month,
      totalAmount: view.totalAmount,
      spentTotal: view.spentTotal,
      remaining: view.remaining,
      utilizationPct: view.utilizationPct,
      status: view.status,
      elapsedFraction: view.elapsedFraction,
      topCategories,
      updatedAt: view.updatedAt,
    };
  }

  private async recentTransactions(ctx: HouseholdContext) {
    const rows = await this.expenses.list(
      ctx.householdId,
      { status: 'ACTIVE' },
      'date_desc',
      null,
      RECENT_TRANSACTIONS,
    );
    const counts = await this.expenses.countAttachments(
      ctx.householdId,
      rows.map((e) => e.id),
    );
    return { items: rows.map((e) => toExpenseDto(e, counts.get(e.id) ?? 0)) };
  }

  private async upcomingBills(ctx: HouseholdContext, shared: Shared) {
    const until = addDays(ctx.today, UPCOMING_BILLS_AHEAD_DAYS);
    const open = await shared.openBills();
    const items = open
      .filter((b) => {
        const due = billTerms(b).dueDate;
        return due <= until;
      })
      .sort((a, b) => {
        const da = billTerms(a).dueDate;
        const db = billTerms(b).dueDate;
        return da < db ? -1 : da > db ? 1 : a.id.localeCompare(b.id);
      })
      .map((b) => toBillDto(b, ctx.today));
    return { items, until };
  }

  private async outstandingTotal(ctx: HouseholdContext, shared: Shared) {
    const open = await shared.openBills();
    let total = '0.00';
    for (const bill of open) {
      const outstanding = outstandingAsOf(
        billTerms(bill),
        formatMoney(bill.paidAmount),
        bill.status,
        ctx.today,
      );
      total = addMoney(total, outstanding);
    }
    return { total, billCount: open.length, metric: 'Outstanding' as const };
  }

  /** Budgets at 80%+, overdue bills, unusually high open bills — severity first. */
  private async attention(ctx: HouseholdContext, shared: Shared) {
    const [view, open] = await Promise.all([shared.budget(), shared.openBills()]);

    type AttentionItem = {
      type: 'BUDGET_TOTAL' | 'BUDGET_CATEGORY' | 'OVERDUE_BILL' | 'UNUSUALLY_HIGH_BILL';
      categoryId: string | null;
      name: string | null;
      status: string | null;
      utilizationPct: number | null;
      spent: string | null;
      limit: string | null;
      billId?: string;
      outstanding?: string;
      dueDate?: string;
      severity: number;
    };

    const items: AttentionItem[] = [];

    if (view) {
      items.push({
        type: 'BUDGET_TOTAL',
        categoryId: null,
        name: null,
        status: view.status,
        utilizationPct: view.utilizationPct,
        spent: view.spentTotal,
        limit: view.totalAmount,
        severity: statusRank(view.status),
      });
      for (const c of view.categories) {
        items.push({
          type: 'BUDGET_CATEGORY',
          categoryId: c.categoryId,
          name: c.name,
          status: c.status,
          utilizationPct: c.utilizationPct,
          spent: c.spent,
          limit: c.limit,
          severity: statusRank(c.status),
        });
      }
    }

    for (const bill of open) {
      const terms = billTerms(bill);
      const overdue = isBillOverdue(bill.status, terms.dueDate, ctx.today);
      const outstanding = outstandingAsOf(
        terms,
        formatMoney(bill.paidAmount),
        bill.status,
        ctx.today,
      );
      if (overdue) {
        items.push({
          type: 'OVERDUE_BILL',
          categoryId: null,
          name: bill.account.nickname,
          status: bill.status,
          utilizationPct: null,
          spent: null,
          limit: null,
          billId: bill.id,
          outstanding,
          dueDate: terms.dueDate,
          severity: 3,
        });
      }
      if (bill.isUnusuallyHigh) {
        items.push({
          type: 'UNUSUALLY_HIGH_BILL',
          categoryId: null,
          name: bill.account.nickname,
          status: bill.status,
          utilizationPct: null,
          spent: null,
          limit: null,
          billId: bill.id,
          outstanding,
          dueDate: terms.dueDate,
          severity: 2,
        });
      }
    }

    const filtered = items
      .filter((i) => {
        if (i.type === 'BUDGET_TOTAL' || i.type === 'BUDGET_CATEGORY') {
          return i.status !== 'OK';
        }
        return true;
      })
      .sort(
        (a, b) =>
          b.severity - a.severity ||
          (b.utilizationPct ?? Number.MAX_SAFE_INTEGER) -
            (a.utilizationPct ?? Number.MAX_SAFE_INTEGER) ||
          (a.dueDate ?? '').localeCompare(b.dueDate ?? ''),
      )
      .map(({ severity: _s, ...rest }) => rest);

    return { items: filtered };
  }

  private monthStart(ctx: HouseholdContext): DateOnly {
    return startOfMonth(yearMonthOf(ctx.today as DateOnly));
  }
}
