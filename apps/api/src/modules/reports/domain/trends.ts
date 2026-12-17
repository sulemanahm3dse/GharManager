import { compareMoney } from '@gharmanager/shared';
import { fromCents, toCents } from '../../expenses/domain/expense-amount';

/**
 * Categories whose spend rose ≥ `minPct` for three consecutive month-over-month
 * steps and whose latest month is at least `minMonthly`.
 */
export function risingCategories(input: {
  /** Oldest → newest month keys. */
  months: string[];
  /** categoryId → amount per month (same order as `months`). */
  seriesByCategory: Map<string, string[]>;
  names: Map<string, string>;
  minPct: number;
  minMonthly: string;
}): Array<{
  categoryId: string;
  name: string;
  months: string[];
  amounts: string[];
  growthPct: number[];
}> {
  const out: Array<{
    categoryId: string;
    name: string;
    months: string[];
    amounts: string[];
    growthPct: number[];
  }> = [];

  if (input.months.length < 4) return out;

  for (const [categoryId, amounts] of input.seriesByCategory) {
    if (amounts.length !== input.months.length) continue;
    const last = amounts[amounts.length - 1] ?? '0.00';
    if (compareMoney(last, input.minMonthly) < 0) continue;

    for (let end = 3; end < amounts.length; end++) {
      const window = amounts.slice(end - 3, end + 1);
      const growth: number[] = [];
      let rising = true;
      for (let i = 1; i < window.length; i++) {
        const prev = toCents(window[i - 1] ?? '0.00');
        const curr = toCents(window[i] ?? '0.00');
        if (prev <= 0n) {
          rising = false;
          break;
        }
        const pct = Number(((curr - prev) * 1000n) / prev) / 10;
        growth.push(pct);
        if (pct < input.minPct) {
          rising = false;
          break;
        }
      }
      if (rising && growth.length === 3) {
        out.push({
          categoryId,
          name: input.names.get(categoryId) ?? 'Unknown',
          months: input.months.slice(end - 3, end + 1),
          amounts: window,
          growthPct: growth,
        });
        break;
      }
    }
  }

  return out.sort((a, b) =>
    compareMoney(b.amounts[b.amounts.length - 1] ?? '0', a.amounts[a.amounts.length - 1] ?? '0'),
  );
}

/** 3-month trailing average ending at each index (null until enough points). */
export function movingAverage3(amounts: string[]): Array<string | null> {
  return amounts.map((_, i) => {
    if (i < 2) return null;
    const sum =
      toCents(amounts[i - 2] ?? '0.00') +
      toCents(amounts[i - 1] ?? '0.00') +
      toCents(amounts[i] ?? '0.00');
    return fromCents(sum / 3n);
  });
}

/** Month-over-month percent change; null when previous is 0. */
export function monthOverMonthPct(prev: string, curr: string): number | null {
  const p = toCents(prev);
  if (p === 0n) return null;
  const c = toCents(curr);
  return Number(((c - p) * 1000n) / p) / 10;
}
