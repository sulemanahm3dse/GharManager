import type { SeriesPoint } from './consumption';
import { toScaled } from './decimal';

export type CostPerUnitTrend = {
  direction: 'UP' | 'DOWN' | 'FLAT' | 'UNKNOWN';
  latest: string | null;
  previous: string | null;
  changePct: number | null;
};

export type SeasonalInsight = {
  latestPeriodEnd: string | null;
  vsLastYearPct: number | null;
  vsLastYearAmount: string | null;
  note: string | null;
};

/** Compare the two most recent points that have cost-per-unit. */
export function costPerUnitTrend(series: readonly SeriesPoint[]): CostPerUnitTrend {
  const withCpu = series.filter((p) => p.costPerUnit != null);
  if (withCpu.length < 2) {
    return {
      direction: 'UNKNOWN',
      latest: withCpu[withCpu.length - 1]?.costPerUnit ?? null,
      previous: null,
      changePct: null,
    };
  }
  const latest = withCpu[withCpu.length - 1]!;
  const previous = withCpu[withCpu.length - 2]!;
  const a = toScaled(latest.costPerUnit!, 2);
  const b = toScaled(previous.costPerUnit!, 2);
  const diff = a - b;
  const changePct =
    b === 0n ? null : Math.round((Number(diff) / Number(b)) * 1000) / 10;
  let direction: CostPerUnitTrend['direction'] = 'FLAT';
  if (changePct != null && Math.abs(changePct) >= 2) {
    direction = changePct > 0 ? 'UP' : 'DOWN';
  } else if (changePct == null && diff !== 0n) {
    direction = diff > 0n ? 'UP' : 'DOWN';
  }
  return {
    direction,
    latest: latest.costPerUnit,
    previous: previous.costPerUnit,
    changePct,
  };
}

/** Latest bill's same-month-last-year comparison (seasonality). */
export function seasonalInsight(series: readonly SeriesPoint[]): SeasonalInsight {
  const latest = series[series.length - 1];
  if (!latest?.vsLastYear) {
    return {
      latestPeriodEnd: latest?.periodEnd ?? null,
      vsLastYearPct: null,
      vsLastYearAmount: null,
      note: latest
        ? 'No same-month bill from last year to compare yet.'
        : null,
    };
  }
  const pct = latest.vsLastYear.pct;
  let note: string | null = null;
  if (pct != null && Math.abs(pct) >= 5) {
    note =
      pct > 0
        ? `Billed ${pct}% more than the same month last year.`
        : `Billed ${Math.abs(pct)}% less than the same month last year.`;
  } else if (pct != null) {
    note = 'About the same as the same month last year.';
  }
  return {
    latestPeriodEnd: latest.periodEnd,
    vsLastYearPct: pct,
    vsLastYearAmount: latest.vsLastYear.amount,
    note,
  };
}
