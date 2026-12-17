import { type DateOnly, type YearMonth, addMonths, endOfMonth, yearMonthOf } from '@gharmanager/shared';
import { fromCents, toCents } from '../../expenses/domain/expense-amount';

/** BR-BUD-6, A24 */
export const BUDGET_WARNING_PCT = 80n;
export const BUDGET_EXCEEDED_PCT = 100n;

/** A30: budgets are editable for the current month through 12 months ahead. */
export const MAX_BUDGET_MONTHS_AHEAD = 12;

/** A33: suggestions use the trailing three complete months. */
export const SUGGESTION_TRAILING_MONTHS = 3;

/** Doc 07 workflow 34: suggestions are rounded up to the nearest 500. */
export const SUGGESTION_ROUNDING_CENTS = 50_000n;

export type BudgetStatus = 'OK' | 'WARNING' | 'EXCEEDED';

/** Doc 07 section 5. With limit 0, any spending is EXCEEDED. */
export function budgetStatus(spentCents: bigint, limitCents: bigint): BudgetStatus {
  if (limitCents === 0n) return spentCents > 0n ? 'EXCEEDED' : 'OK';
  if (spentCents * 100n >= limitCents * BUDGET_EXCEEDED_PCT) return 'EXCEEDED';
  if (spentCents * 100n >= limitCents * BUDGET_WARNING_PCT) return 'WARNING';
  return 'OK';
}

/**
 * Spent / limit as a percentage with one decimal, or null when the limit is 0.
 * Truncated, so the displayed figure never reaches a threshold before the status does.
 */
export function utilizationPct(spentCents: bigint, limitCents: bigint): number | null {
  if (limitCents === 0n) return null;
  return Number((spentCents * 1000n) / limitCents) / 10;
}

export type AllocationExcess = { total: string; allocated: string; excess: string };

/** BR-BUD-2: the sum of category limits must not exceed the total. */
export function allocationExcess(total: string, limits: readonly string[]): AllocationExcess | null {
  const totalCents = toCents(total);
  const allocatedCents = limits.reduce((sum, l) => sum + toCents(l), 0n);
  if (allocatedCents <= totalCents) return null;
  return {
    total: fromCents(totalCents),
    allocated: fromCents(allocatedCents),
    excess: fromCents(allocatedCents - totalCents),
  };
}

/** A30: only the current month through 12 months ahead can be created, replaced, or deleted. */
export function isBudgetMonthEditable(month: string, today: string): boolean {
  const current = yearMonthOf(today as DateOnly);
  return month >= current && month <= addMonths(current, MAX_BUDGET_MONTHS_AHEAD);
}

/** Days elapsed / days in month for the current month only (pace display). */
export function elapsedFraction(month: string, today: string): number | null {
  if (yearMonthOf(today as DateOnly) !== month) return null;
  const daysInMonth = Number(endOfMonth(month as YearMonth).slice(8, 10));
  return Math.round((Number(today.slice(8, 10)) / daysInMonth) * 10_000) / 10_000;
}

/** A33: the trailing complete months before `target`, never including the current month. */
export function suggestionWindow(target: string, today: string): { from: YearMonth; to: YearMonth } {
  const lastComplete = addMonths(yearMonthOf(today as DateOnly), -1);
  const beforeTarget = addMonths(target as YearMonth, -1);
  const to = beforeTarget < lastComplete ? beforeTarget : lastComplete;
  return { from: addMonths(to, -(SUGGESTION_TRAILING_MONTHS - 1)), to };
}

/** Monthly average over `months`, rounded up to the nearest 500. */
export function suggestedLimitCents(totalCents: bigint, months: number): bigint {
  if (totalCents <= 0n) return 0n;
  const divisor = BigInt(months) * SUGGESTION_ROUNDING_CENTS;
  return ((totalCents + divisor - 1n) / divisor) * SUGGESTION_ROUNDING_CENTS;
}

export type BudgetLine = {
  categoryId: string;
  name: string;
  archived: boolean;
  limit: string;
  rolloverEnabled: boolean;
  /** Precomputed carry-in (0 when rollover off or no previous row). */
  carryInCents?: bigint;
};

/** BR-BUD-9: unused previous base limit, never negative, never cumulative. */
export function carryInCents(previousBaseLimitCents: bigint, previousSpentCents: bigint): bigint {
  const unused = previousBaseLimitCents - previousSpentCents;
  return unused > 0n ? unused : 0n;
}

/** Doc 07 section 5 formulas over a stored plan and the month's active spending per category. */
export function summarizeBudget(input: {
  totalAmount: string;
  lines: readonly BudgetLine[];
  spentByCategory: ReadonlyMap<string, bigint>;
}) {
  const baseTotalCents = toCents(input.totalAmount);
  let spentTotalCents = 0n;
  for (const cents of input.spentByCategory.values()) spentTotalCents += cents;

  let allocatedCents = 0n;
  let limitedSpentCents = 0n;
  let carryInTotalCents = 0n;
  const categories = input.lines.map((line) => {
    const limitCents = toCents(line.limit);
    const spentCents = input.spentByCategory.get(line.categoryId) ?? 0n;
    const carry =
      line.rolloverEnabled && line.carryInCents != null && line.carryInCents > 0n
        ? line.carryInCents
        : 0n;
    const effectiveLimitCents = limitCents + carry;
    allocatedCents += limitCents;
    limitedSpentCents += spentCents;
    carryInTotalCents += carry;
    return {
      categoryId: line.categoryId,
      name: line.name,
      archived: line.archived,
      limit: fromCents(limitCents),
      carryIn: fromCents(carry),
      effectiveLimit: fromCents(effectiveLimitCents),
      spent: fromCents(spentCents),
      remaining: fromCents(effectiveLimitCents - spentCents),
      utilizationPct: utilizationPct(spentCents, effectiveLimitCents),
      status: budgetStatus(spentCents, effectiveLimitCents),
      rolloverEnabled: line.rolloverEnabled,
    };
  });

  const effectiveTotalCents = baseTotalCents + carryInTotalCents;

  return {
    totalAmount: fromCents(baseTotalCents),
    effectiveTotal: fromCents(effectiveTotalCents),
    allocatedAmount: fromCents(allocatedCents),
    unallocatedAmount: fromCents(baseTotalCents - allocatedCents),
    spentTotal: fromCents(spentTotalCents),
    remaining: fromCents(effectiveTotalCents - spentTotalCents),
    utilizationPct: utilizationPct(spentTotalCents, effectiveTotalCents),
    status: budgetStatus(spentTotalCents, effectiveTotalCents),
    noLimitSpent: fromCents(spentTotalCents - limitedSpentCents),
    categories,
  };
}

export type BudgetSummary = ReturnType<typeof summarizeBudget>;

const STATUS_RANK: Record<BudgetStatus, number> = { EXCEEDED: 2, WARNING: 1, OK: 0 };

export function statusRank(status: BudgetStatus): number {
  return STATUS_RANK[status];
}
