import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import {
  type DateOnly,
  ErrorCodes,
  type UpsertBudgetInput,
  type YearMonth,
  addMonths,
  endOfMonth,
  yearMonthOf,
} from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { isUniqueViolation } from '../../../common/db/prisma-errors';
import { type DbClient, UnitOfWork } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { ExpenseCategoriesRepository } from '../../catalog/repositories/expense-categories.repository';
import { fromCents, toCents } from '../../expenses/domain/expense-amount';
import { fromDbDate } from '../../expenses/domain/expense-date';
import { formatMoney } from '../../expenses/mappers/expense.mapper';
import { ExpensesRepository } from '../../expenses/repositories/expenses.repository';
import {
  SUGGESTION_TRAILING_MONTHS,
  allocationExcess,
  budgetStatus,
  carryInCents,
  elapsedFraction,
  isBudgetMonthEditable,
  suggestedLimitCents,
  suggestionWindow,
  summarizeBudget,
  utilizationPct,
} from '../domain/budget-math';
import {
  type BudgetLineInput,
  type BudgetWithCategories,
  BudgetsRepository,
} from '../repositories/budgets.repository';

function monthOf(date: Date): YearMonth {
  return yearMonthOf(fromDbDate(date));
}

function budgetNotFound(month: string, message = 'No budget for this month') {
  return new DomainError(ErrorCodes.BUDGET_NOT_FOUND, message, 404, { month });
}

function assertManager(ctx: HouseholdContext) {
  if (ctx.role === 'MEMBER') throw DomainError.forbidden();
}

function toBudgetSnapshot(b: BudgetWithCategories) {
  return {
    month: monthOf(b.month),
    totalAmount: formatMoney(b.totalAmount),
    categories: b.categories.map((c) => ({
      categoryId: c.categoryId,
      limitAmount: formatMoney(c.limitAmount),
    })),
  };
}

@Injectable()
export class BudgetsService {
  constructor(
    private readonly budgets: BudgetsRepository,
    private readonly expenses: ExpensesRepository,
    private readonly categories: ExpenseCategoriesRepository,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
  ) {}

  /** BUD-01 */
  async get(ctx: HouseholdContext, month: string) {
    const view = await this.viewForMonth(ctx, month);
    if (!view) throw budgetNotFound(month);
    return view;
  }

  /** Budget with utilization computed on read (BR-BUD-4), or null when no plan exists. */
  async viewForMonth(ctx: HouseholdContext, month: string, db?: DbClient) {
    const budget = await this.budgets.findByMonth(ctx.householdId, month, db);
    if (!budget) return null;
    const spent = await this.spentByCategory(ctx.householdId, month, db);
    return this.toView(budget, spent, ctx.today, db);
  }

  /** BUD-07: budget versus actual for the last N months (including months with no plan). */
  async history(ctx: HouseholdContext, monthsCount: number) {
    const current = yearMonthOf(ctx.today as DateOnly);
    const months: YearMonth[] = [];
    for (let i = monthsCount - 1; i >= 0; i--) {
      months.push(addMonths(current, -i));
    }
    const from = months[0]!;
    const to = months[months.length - 1]!;
    const [rows, daily] = await Promise.all([
      this.budgets.list(ctx.householdId, from, to),
      this.expenses.sumBy(
        ctx.householdId,
        { status: 'ACTIVE', from: `${from}-01`, to: endOfMonth(to) },
        'expenseDate',
      ),
    ]);
    const budgetByMonth = new Map(rows.map((b) => [monthOf(b.month), b] as const));
    const spentByMonth = new Map<string, bigint>();
    for (const row of daily) {
      if (!(row.key instanceof Date)) continue;
      const month = monthOf(row.key);
      spentByMonth.set(month, (spentByMonth.get(month) ?? 0n) + toCents(formatMoney(row.amount)));
    }

    return {
      data: months.map((month) => {
        const spent = spentByMonth.get(month) ?? 0n;
        const budget = budgetByMonth.get(month);
        if (!budget) {
          return {
            month,
            exists: false as const,
            totalAmount: null,
            spentTotal: fromCents(spent),
            remaining: null,
            utilizationPct: null,
            status: null,
            metric: 'Spent' as const,
          };
        }
        const total = toCents(formatMoney(budget.totalAmount));
        return {
          month,
          exists: true as const,
          totalAmount: fromCents(total),
          spentTotal: fromCents(spent),
          remaining: fromCents(total - spent),
          utilizationPct: utilizationPct(spent, total),
          status: budgetStatus(spent, total),
          metric: 'Spent' as const,
        };
      }),
    };
  }

  /** BUD-02 */
  async list(ctx: HouseholdContext, query: { from?: string; to?: string }) {
    const rows = await this.budgets.list(ctx.householdId, query.from, query.to);
    const oldest = rows[rows.length - 1];
    const newest = rows[0];
    if (!oldest || !newest) return { data: [] };

    const daily = await this.expenses.sumBy(
      ctx.householdId,
      {
        status: 'ACTIVE',
        from: `${monthOf(oldest.month)}-01`,
        to: endOfMonth(monthOf(newest.month)),
      },
      'expenseDate',
    );
    const spentByMonth = new Map<string, bigint>();
    for (const row of daily) {
      if (!(row.key instanceof Date)) continue;
      const month = monthOf(row.key);
      spentByMonth.set(month, (spentByMonth.get(month) ?? 0n) + toCents(formatMoney(row.amount)));
    }

    return {
      data: rows.map((b) => {
        const month = monthOf(b.month);
        const spent = spentByMonth.get(month) ?? 0n;
        const total = toCents(formatMoney(b.totalAmount));
        return {
          month,
          totalAmount: fromCents(total),
          spentTotal: fromCents(spent),
          utilizationPct: utilizationPct(spent, total),
          status: budgetStatus(spent, total),
          updatedAt: b.updatedAt.toISOString(),
        };
      }),
    };
  }

  /** BUD-03: create or replace atomically; `created` decides 201 versus 200. */
  async upsert(ctx: HouseholdContext, month: string, body: UpsertBudgetInput) {
    assertManager(ctx);
    this.assertEditableMonth(month, ctx.today);

    const excess = allocationExcess(
      body.totalAmount,
      body.categories.map((c) => c.limitAmount),
    );
    if (excess) {
      throw new DomainError(
        ErrorCodes.ALLOCATION_EXCEEDS_TOTAL,
        'Category limits exceed the total',
        422,
        excess,
      );
    }
    const lines: BudgetLineInput[] = body.categories.map((c) => ({
      categoryId: c.categoryId,
      limitAmount: c.limitAmount,
      rolloverEnabled: c.rolloverEnabled ?? false,
    }));

    try {
      return await this.uow.run(async (tx) => {
        const existing = (await this.budgets.lockByMonth(ctx.householdId, month, tx))
          ? await this.budgets.findByMonth(ctx.householdId, month, tx)
          : null;
        if (
          existing &&
          (!body.updatedAt || new Date(body.updatedAt).getTime() !== existing.updatedAt.getTime())
        ) {
          throw DomainError.conflict(ErrorCodes.STALE_WRITE, 'Budget was changed by someone else', {
            updatedAt: existing.updatedAt.toISOString(),
          });
        }
        await this.assertCategories(ctx.householdId, body.categories, existing, tx);

        if (existing) {
          await this.budgets.replace(ctx.householdId, existing, body.totalAmount, lines, tx);
        } else {
          await this.budgets.create(
            {
              id: uuidv7(),
              householdId: ctx.householdId,
              month,
              totalAmount: body.totalAmount,
              createdByMemberId: ctx.memberId,
              lines,
            },
            tx,
          );
        }

        const saved = await this.budgets.findByMonth(ctx.householdId, month, tx);
        if (!saved) throw budgetNotFound(month);
        await this.audit.record(
          {
            householdId: ctx.householdId,
            actorUserId: ctx.userId,
            action: existing ? 'BUDGET_UPDATED' : 'BUDGET_CREATED',
            entityType: 'budget',
            entityId: saved.id,
            ...(existing ? { before: toBudgetSnapshot(existing) } : {}),
            after: toBudgetSnapshot(saved),
          },
          tx,
        );

        const spent = await this.spentByCategory(ctx.householdId, month, tx);
        return { created: !existing, body: await this.toView(saved, spent, ctx.today, tx) };
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw DomainError.conflict(ErrorCodes.STALE_WRITE, 'Budget was created by someone else');
      }
      throw err;
    }
  }

  /** BUD-04: copy the most recent earlier plan, skipping categories that are no longer active. */
  async copyFromPrevious(ctx: HouseholdContext, month: string) {
    assertManager(ctx);
    this.assertEditableMonth(month, ctx.today);

    try {
      return await this.uow.run(async (tx) => {
        if (await this.budgets.findByMonth(ctx.householdId, month, tx)) {
          throw DomainError.conflict(ErrorCodes.BUDGET_EXISTS, 'A budget already exists', { month });
        }
        const source = await this.budgets.findLatestBefore(ctx.householdId, month, tx);
        if (!source) throw budgetNotFound(month, 'No earlier budget to copy');

        const usable = (c: BudgetWithCategories['categories'][number]) =>
          c.category.isActive && !c.category.archivedAt;
        const kept = source.categories.filter(usable);
        const skippedCategoryIds = source.categories.filter((c) => !usable(c)).map((c) => c.categoryId);

        const id = uuidv7();
        await this.budgets.create(
          {
            id,
            householdId: ctx.householdId,
            month,
            totalAmount: formatMoney(source.totalAmount),
            createdByMemberId: ctx.memberId,
            lines: kept.map((c) => ({
              categoryId: c.categoryId,
              limitAmount: formatMoney(c.limitAmount),
              rolloverEnabled: c.rolloverEnabled,
            })),
          },
          tx,
        );
        const saved = await this.budgets.findByMonth(ctx.householdId, month, tx);
        if (!saved) throw budgetNotFound(month);

        const copiedFrom = monthOf(source.month);
        await this.audit.record(
          {
            householdId: ctx.householdId,
            actorUserId: ctx.userId,
            action: 'BUDGET_COPIED',
            entityType: 'budget',
            entityId: id,
            after: { ...toBudgetSnapshot(saved), copiedFrom, skippedCategoryIds },
          },
          tx,
        );

        const spent = await this.spentByCategory(ctx.householdId, month, tx);
        return {
          ...(await this.toView(saved, spent, ctx.today, tx)),
          copiedFrom,
          skippedCategoryIds,
        };
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw DomainError.conflict(ErrorCodes.BUDGET_EXISTS, 'A budget already exists', { month });
      }
      throw err;
    }
  }

  /** BUD-05: only current or future plans; the category rows go with it, expenses are untouched. */
  async remove(ctx: HouseholdContext, month: string): Promise<void> {
    assertManager(ctx);
    this.assertEditableMonth(month, ctx.today);

    await this.uow.run(async (tx) => {
      if (!(await this.budgets.lockByMonth(ctx.householdId, month, tx))) throw budgetNotFound(month);
      const existing = await this.budgets.findByMonth(ctx.householdId, month, tx);
      if (!existing) throw budgetNotFound(month);

      await this.budgets.delete(ctx.householdId, existing.id, tx);
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'BUDGET_DELETED',
          entityType: 'budget',
          entityId: existing.id,
          before: toBudgetSnapshot(existing),
        },
        tx,
      );
    });
  }

  /** BUD-06: trailing three complete months per active category, rounded up to 500 (A33). */
  async suggestions(ctx: HouseholdContext, month?: string) {
    assertManager(ctx);
    const target = month ?? yearMonthOf(ctx.today as DateOnly);
    const window = suggestionWindow(target, ctx.today);

    const [rows, categories] = await Promise.all([
      this.expenses.sumBy(
        ctx.householdId,
        { status: 'ACTIVE', from: `${window.from}-01`, to: endOfMonth(window.to) },
        'categoryId',
      ),
      this.categories.list(ctx.householdId, false),
    ]);
    const spent = new Map<string, bigint>();
    for (const row of rows) {
      if (typeof row.key === 'string') spent.set(row.key, toCents(formatMoney(row.amount)));
    }

    const months = BigInt(SUGGESTION_TRAILING_MONTHS);
    let total = 0n;
    const items = categories
      .filter((c) => c.isActive)
      .map((c) => {
        const trailing = spent.get(c.id) ?? 0n;
        const suggested = suggestedLimitCents(trailing, SUGGESTION_TRAILING_MONTHS);
        total += suggested;
        return {
          categoryId: c.id,
          name: c.name,
          average: fromCents(trailing / months),
          suggested: fromCents(suggested),
        };
      });

    return { month: target, basedOn: window, categories: items, total: fromCents(total) };
  }

  private async toView(
    budget: BudgetWithCategories,
    spent: Map<string, bigint>,
    today: string,
    db?: DbClient,
  ) {
    const month = monthOf(budget.month);
    const needsCarry = budget.categories.some((c) => c.rolloverEnabled);
    const prevLimits = new Map<string, bigint>();
    let prevSpent = new Map<string, bigint>();
    if (needsCarry) {
      const prevMonth = addMonths(month, -1);
      const prev = await this.budgets.findByMonth(budget.householdId, prevMonth, db);
      if (prev) {
        for (const c of prev.categories) {
          prevLimits.set(c.categoryId, toCents(formatMoney(c.limitAmount)));
        }
        prevSpent = await this.spentByCategory(budget.householdId, prevMonth, db);
      }
    }

    return {
      month,
      ...summarizeBudget({
        totalAmount: formatMoney(budget.totalAmount),
        lines: budget.categories.map((c) => {
          const carry =
            c.rolloverEnabled && prevLimits.has(c.categoryId)
              ? carryInCents(prevLimits.get(c.categoryId)!, prevSpent.get(c.categoryId) ?? 0n)
              : 0n;
          return {
            categoryId: c.categoryId,
            name: c.category.name,
            archived: c.category.archivedAt !== null,
            limit: formatMoney(c.limitAmount),
            rolloverEnabled: c.rolloverEnabled,
            carryInCents: carry,
          };
        }),
        spentByCategory: spent,
      }),
      elapsedFraction: elapsedFraction(month, today),
      createdAt: budget.createdAt.toISOString(),
      updatedAt: budget.updatedAt.toISOString(),
    };
  }

  private async spentByCategory(
    householdId: string,
    month: string,
    db?: DbClient,
  ): Promise<Map<string, bigint>> {
    const rows = await this.expenses.sumBy(
      householdId,
      { status: 'ACTIVE', from: `${month}-01`, to: endOfMonth(month as YearMonth) },
      'categoryId',
      db,
    );
    const spent = new Map<string, bigint>();
    for (const row of rows) {
      if (typeof row.key === 'string') spent.set(row.key, toCents(formatMoney(row.amount)));
    }
    return spent;
  }

  private assertEditableMonth(month: string, today: string) {
    if (!isBudgetMonthEditable(month, today)) {
      throw new DomainError(
        ErrorCodes.MONTH_OUT_OF_RANGE,
        'Budgets can be changed for the current month through 12 months ahead',
        422,
        { field: 'month', month },
      );
    }
  }

  /** Doc 07 workflow 34: each category in this household and active; rows already in the plan may stay. */
  private async assertCategories(
    householdId: string,
    lines: UpsertBudgetInput['categories'],
    existing: BudgetWithCategories | null,
    db: DbClient,
  ) {
    if (lines.length === 0) return;
    const found = await this.categories.listByIds(
      householdId,
      lines.map((l) => l.categoryId),
      db,
    );
    const byId = new Map(found.map((c) => [c.id, c]));
    const alreadyPlanned = new Set(existing?.categories.map((c) => c.categoryId) ?? []);

    lines.forEach((line, i) => {
      const field = `categories.${i}.categoryId`;
      const category = byId.get(line.categoryId);
      if (!category) {
        throw new DomainError(ErrorCodes.INVALID_REFERENCE, 'Invalid reference', 422, { field });
      }
      if ((!category.isActive || category.archivedAt) && !alreadyPlanned.has(line.categoryId)) {
        throw new DomainError(ErrorCodes.CATEGORY_INACTIVE, 'Category is inactive', 422, { field });
      }
    });
  }
}
