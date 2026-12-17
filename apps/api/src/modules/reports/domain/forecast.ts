import { fromCents } from '../../expenses/domain/expense-amount';

/** BR-RPT-5 / A33: trailing complete months used for variable averages. */
export const FORECAST_TRAILING_MONTHS = 3;

/** Minimum complete months with history before variable estimates are shown. */
export const FORECAST_MIN_HISTORY_MONTHS = 2;

export type ForecastVariableCategory = {
  categoryId: string;
  name: string;
  amountCents: bigint;
};

export type ForecastPartsCents = {
  carriedOverCents: bigint;
  knownBillsCents: bigint;
  plannedRecurringCents: bigint;
  expectedBillsCents: bigint;
  variable: ForecastVariableCategory[];
  /** Per trailing month total of variable spend (for low/high band). */
  variableMonthTotalsCents: bigint[];
  includeVariable: boolean;
};

/** Assemble labelled forecast totals from pre-aggregated cents. */
export function assembleForecast(parts: ForecastPartsCents) {
  const knownCents =
    parts.carriedOverCents +
    parts.knownBillsCents +
    parts.plannedRecurringCents +
    parts.expectedBillsCents;

  const variableCents = parts.includeVariable
    ? parts.variable.reduce((sum, v) => sum + v.amountCents, 0n)
    : 0n;

  const estimateCents = knownCents + variableCents;

  let lowCents = estimateCents;
  let highCents = estimateCents;
  if (parts.includeVariable && parts.variableMonthTotalsCents.length > 0) {
    const cheapest = parts.variableMonthTotalsCents.reduce((a, b) => (a < b ? a : b));
    const dearest = parts.variableMonthTotalsCents.reduce((a, b) => (a > b ? a : b));
    lowCents = knownCents + cheapest;
    highCents = knownCents + dearest;
  }

  return {
    estimate: fromCents(estimateCents),
    low: fromCents(lowCents),
    high: fromCents(highCents),
    components: {
      carriedOver: fromCents(parts.carriedOverCents),
      knownBills: fromCents(parts.knownBillsCents),
      plannedRecurring: fromCents(parts.plannedRecurringCents),
      expectedBills: fromCents(parts.expectedBillsCents),
      variable: parts.includeVariable
        ? parts.variable.map((v) => ({
            categoryId: v.categoryId,
            name: v.name,
            amount: fromCents(v.amountCents),
          }))
        : [],
    },
  };
}

/** Average of category totals over `months`, floored in cents. */
export function averageCents(totalCents: bigint, months: number): bigint {
  if (months <= 0) return 0n;
  return totalCents / BigInt(months);
}
