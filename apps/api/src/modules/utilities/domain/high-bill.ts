import { divRound, fromScaled, ratio, toScaled } from './decimal';

/** BR-UTL-9, A9: thresholds are constants for the MVP. */
export const HIGH_BILL_LOOKBACK = 3;

export type BillMeasure = { amountDue: string; unitsConsumed: string | null };

export type HighBillResult = {
  isUnusuallyHigh: boolean;
  basis: 'AMOUNT' | 'UNITS' | null;
  average: string | null;
  averageUnits: string | null;
  ratio: number | null;
};

const NOT_FLAGGED: HighBillResult = {
  isUnusuallyHigh: false,
  basis: null,
  average: null,
  averageUnits: null,
  ratio: null,
};

/**
 * `previous` must be the most recent non-void bills of the account with an earlier period end.
 * `x > 1.5 * (sum / n)` is evaluated as `2nx > 3sum` to stay in integers.
 */
export function isUnusuallyHigh(bill: BillMeasure, previous: readonly BillMeasure[]): HighBillResult {
  if (previous.length < HIGH_BILL_LOOKBACK) return NOT_FLAGGED;
  const window = previous.slice(0, HIGH_BILL_LOOKBACK);
  const n = BigInt(window.length);

  const amount = toScaled(bill.amountDue, 2);
  const amountSum = window.reduce((s, b) => s + toScaled(b.amountDue, 2), 0n);
  const average = fromScaled(divRound(amountSum, n), 2);

  const unitsKnown = bill.unitsConsumed !== null && window.every((b) => b.unitsConsumed !== null);
  const units = unitsKnown ? toScaled(bill.unitsConsumed!, 3) : 0n;
  const unitsSum = unitsKnown ? window.reduce((s, b) => s + toScaled(b.unitsConsumed!, 3), 0n) : 0n;
  const averageUnits = unitsKnown ? fromScaled(divRound(unitsSum, n), 3) : null;

  if (amount * 2n * n > amountSum * 3n) {
    return {
      isUnusuallyHigh: true,
      basis: 'AMOUNT',
      average,
      averageUnits,
      ratio: ratio(amount * n, amountSum),
    };
  }
  if (unitsKnown && units * 2n * n > unitsSum * 3n) {
    return {
      isUnusuallyHigh: true,
      basis: 'UNITS',
      average,
      averageUnits,
      ratio: ratio(units * n, unitsSum),
    };
  }
  return { ...NOT_FLAGGED, average, averageUnits, ratio: ratio(amount * n, amountSum) };
}
