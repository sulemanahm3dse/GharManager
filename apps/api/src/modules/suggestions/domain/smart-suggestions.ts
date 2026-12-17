import {
  BUDGET_PACING_SLACK,
  RECURRING_CANDIDATE_MIN_COUNT,
  RECURRING_CANDIDATE_MIN_SPAN_DAYS,
} from '@gharmanager/shared';
import { fromCents, toCents } from '../../expenses/domain/expense-amount';

export type SuggestionDto = {
  key: string;
  type: 'BUDGET_PACING' | 'RECURRING_CANDIDATE';
  title: string;
  body: string;
  hrefHint: 'budget' | 'recurring' | null;
  meta: Record<string, string | number | null>;
};

export function budgetPacingSuggestion(input: {
  month: string;
  elapsedFraction: number | null;
  utilizationPct: number | null;
  status: string;
  spentTotal: string;
  totalAmount: string;
}): SuggestionDto | null {
  if (input.elapsedFraction == null || input.utilizationPct == null) return null;
  if (input.status === 'EXCEEDED') return null;
  const util = input.utilizationPct / 100;
  if (util <= input.elapsedFraction + BUDGET_PACING_SLACK) return null;
  const aheadPts = Math.round((util - input.elapsedFraction) * 1000) / 10;
  return {
    key: `budget-pacing:${input.month}`,
    type: 'BUDGET_PACING',
    title: 'Spending is ahead of pace',
    body: `You've used ${input.utilizationPct}% of the ${input.month} budget with about ${Math.round(input.elapsedFraction * 100)}% of the month gone (≈${aheadPts} pts ahead).`,
    hrefHint: 'budget',
    meta: {
      month: input.month,
      utilizationPct: input.utilizationPct,
      elapsedFraction: input.elapsedFraction,
      spentTotal: input.spentTotal,
      totalAmount: input.totalAmount,
    },
  };
}

export type ManualExpenseSample = {
  categoryId: string;
  categoryName: string;
  amount: string;
  expenseDate: string;
};

export type ExistingRecurring = {
  categoryId: string;
  amount: string;
};

/** Repeated MANUAL expenses with the same category+amount that look like a monthly habit. */
export function recurringCandidates(
  samples: readonly ManualExpenseSample[],
  existing: readonly ExistingRecurring[],
  opts: { minCount: number; minSpanDays: number },
): SuggestionDto[] {
  const existingKeys = new Set(existing.map((r) => `${r.categoryId}|${r.amount}`));
  const groups = new Map<string, ManualExpenseSample[]>();
  for (const s of samples) {
    const key = `${s.categoryId}|${s.amount}`;
    const list = groups.get(key) ?? [];
    list.push(s);
    groups.set(key, list);
  }

  const out: SuggestionDto[] = [];
  for (const [key, rows] of groups) {
    if (existingKeys.has(key)) continue;
    if (rows.length < opts.minCount) continue;
    const dates = rows.map((r) => r.expenseDate).sort();
    const first = dates[0]!;
    const last = dates[dates.length - 1]!;
    const spanDays = Math.round(
      (Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / (24 * 60 * 60 * 1000),
    );
    if (spanDays < opts.minSpanDays) continue;
    const sample = rows[0]!;
    out.push({
      key: `recurring-candidate:${key}`,
      type: 'RECURRING_CANDIDATE',
      title: `Possible recurring: ${sample.categoryName}`,
      body: `${rows.length} manual expenses of ${fromCents(toCents(sample.amount))} in ${sample.categoryName} over ${spanDays} days. Consider a recurring rule.`,
      hrefHint: 'recurring',
      meta: {
        categoryId: sample.categoryId,
        categoryName: sample.categoryName,
        amount: sample.amount,
        count: rows.length,
        spanDays,
      },
    });
  }
  return out.sort((a, b) => Number(b.meta.count ?? 0) - Number(a.meta.count ?? 0)).slice(0, 5);
}
