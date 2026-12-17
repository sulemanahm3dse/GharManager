import { addDays, shiftMonths } from '../../expenses/domain/expense-date';
import { divRound, fromScaled, toScaled } from './decimal';
import { HIGH_BILL_LOOKBACK } from './high-bill';
import { type ReadingPoint } from './meter-sequence';

/** A27: readings within this many days of a period boundary stand in for it. */
export const READING_TOLERANCE_DAYS = 3;

export type AnalysisBill = {
  id: string;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  amountDue: string;
  unitsConsumed: string | null;
  isUnusuallyHigh: boolean;
};

export type Change = { amount: string; pct: number | null };

export type SeriesPoint = {
  billId: string;
  periodStart: string;
  periodEnd: string;
  billed: string;
  units: string | null;
  unitsSource: 'BILL' | 'READINGS' | null;
  costPerUnit: string | null;
  vsPrevious: Change | null;
  vsLastYear: Change | null;
  vsAvg3: Change | null;
  gapBefore: boolean;
  isUnusuallyHigh: boolean;
};

function lastReadingNear(boundary: string, readings: readonly ReadingPoint[]): ReadingPoint | null {
  const from = addDays(boundary, -READING_TOLERANCE_DAYS);
  const to = addDays(boundary, READING_TOLERANCE_DAYS);
  let found: ReadingPoint | null = null;
  for (const r of readings) {
    if (r.readingDate >= from && r.readingDate <= to) found = r;
  }
  return found;
}

/** A27; `readings` sorted by date ascending. Null when a boundary is missing or a reset intervenes. */
export function unitsFromReadings(
  periodStart: string,
  periodEnd: string,
  readings: readonly ReadingPoint[],
): string | null {
  const start = lastReadingNear(periodStart, readings);
  const end = lastReadingNear(periodEnd, readings);
  if (!start || !end || end.readingDate <= start.readingDate) return null;
  const resetBetween = readings.some(
    (r) => r.isReset && r.readingDate > start.readingDate && r.readingDate <= end.readingDate,
  );
  if (resetBetween) return null;
  const diff = toScaled(end.readingValue, 3) - toScaled(start.readingValue, 3);
  return diff >= 0n ? fromScaled(diff, 3) : null;
}

function change(current: bigint, base: bigint): Change {
  const pct = base === 0n ? null : Math.round((Number(current - base) / Number(base)) * 1000) / 10;
  return { amount: fromScaled(current - base, 2), pct };
}

function costPerUnit(billedCents: bigint, unitsMilli: bigint): string | null {
  return unitsMilli > 0n ? fromScaled(divRound(billedCents * 1000n, unitsMilli), 2) : null;
}

/** Doc 06 section 9. `bills` are non-void, sorted by period end ascending; billed figures are not spending. */
export function buildAnalysisSeries(
  bills: readonly AnalysisBill[],
  readings: readonly ReadingPoint[],
): SeriesPoint[] {
  return bills.map((bill, index) => {
    const billed = toScaled(bill.amountDue, 2);
    const readingUnits =
      bill.unitsConsumed === null
        ? unitsFromReadings(bill.billingPeriodStart, bill.billingPeriodEnd, readings)
        : null;
    const units = bill.unitsConsumed ?? readingUnits;

    const previous = index > 0 ? bills[index - 1]! : null;
    const lastYearMonth = shiftMonths(bill.billingPeriodEnd, -12).slice(0, 7);
    const lastYear = bills
      .slice(0, index)
      .reverse()
      .find((b) => b.billingPeriodEnd.slice(0, 7) === lastYearMonth);
    const trailing = bills.slice(Math.max(0, index - HIGH_BILL_LOOKBACK), index);
    const trailingAvg =
      trailing.length === HIGH_BILL_LOOKBACK
        ? divRound(trailing.reduce((s, b) => s + toScaled(b.amountDue, 2), 0n), BigInt(trailing.length))
        : null;

    return {
      billId: bill.id,
      periodStart: bill.billingPeriodStart,
      periodEnd: bill.billingPeriodEnd,
      billed: bill.amountDue,
      units,
      unitsSource: bill.unitsConsumed !== null ? 'BILL' : readingUnits !== null ? 'READINGS' : null,
      costPerUnit: units === null ? null : costPerUnit(billed, toScaled(units, 3)),
      vsPrevious: previous ? change(billed, toScaled(previous.amountDue, 2)) : null,
      vsLastYear: lastYear ? change(billed, toScaled(lastYear.amountDue, 2)) : null,
      vsAvg3: trailingAvg === null ? null : change(billed, trailingAvg),
      gapBefore:
        previous !== null &&
        bill.billingPeriodStart > addDays(previous.billingPeriodEnd, READING_TOLERANCE_DAYS),
      isUnusuallyHigh: bill.isUnusuallyHigh,
    };
  });
}

export function seriesAverage(series: readonly SeriesPoint[]) {
  if (series.length === 0) return { billed: null, units: null, costPerUnit: null };
  const billedSum = series.reduce((s, p) => s + toScaled(p.billed, 2), 0n);
  const withUnits = series.filter((p) => p.units !== null);
  const unitsSum = withUnits.reduce((s, p) => s + toScaled(p.units!, 3), 0n);
  const billedWithUnits = withUnits.reduce((s, p) => s + toScaled(p.billed, 2), 0n);
  return {
    billed: fromScaled(divRound(billedSum, BigInt(series.length)), 2),
    units: withUnits.length ? fromScaled(divRound(unitsSum, BigInt(withUnits.length)), 3) : null,
    costPerUnit: withUnits.length ? costPerUnit(billedWithUnits, unitsSum) : null,
  };
}
