import { type DateOnly, startOfMonth, yearMonthOf } from '@gharmanager/shared';
import { toCents } from './expense-amount';

/**
 * Shares of `amounts` in percent with one decimal, summing to exactly 100.0 when the total
 * is positive; the rounding remainder goes to the largest group (doc 05 section 9).
 */
export function sharePercentages(amounts: string[]): number[] {
  const cents = amounts.map(toCents);
  const total = cents.reduce((a, b) => a + b, 0n);
  if (total <= 0n) return amounts.map(() => 0);

  const tenths = cents.map((c) => (c * 2000n + total) / (2n * total));
  const assigned = tenths.reduce((a, b) => a + b, 0n);
  let largest = 0;
  cents.forEach((c, i) => {
    if (c > (cents[largest] ?? 0n)) largest = i;
  });
  tenths[largest] = (tenths[largest] ?? 0n) + (1000n - assigned);
  return tenths.map((t) => Number(t) / 10);
}

/** Missing bounds default to the current month to date. */
export function resolveReportRange(
  from: string | undefined,
  to: string | undefined,
  today: string,
): { from: DateOnly; to: DateOnly } {
  const end = (to ?? today) as DateOnly;
  const start = (from ?? startOfMonth(yearMonthOf(end))) as DateOnly;
  return { from: start, to: end };
}

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/** Quote a CSV cell and neutralize spreadsheet formula injection. */
export function csvCell(value: string | null | undefined): string {
  if (value === null || value === undefined) return '';
  const safe = FORMULA_PREFIX.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function csvRow(values: Array<string | null | undefined>): string {
  return values.map(csvCell).join(',');
}
