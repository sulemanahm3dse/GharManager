import {
  WidgetTimeoutError,
  changePct,
  mapWithConcurrency,
  memo,
  previousMonthSpan,
  topWithOther,
  withTimeout,
} from './dashboard-widgets';

describe('BR-RPT-4 month over month span', () => {
  it('compares the same day span of the previous month', () => {
    expect(previousMonthSpan('2027-03-15')).toEqual({ from: '2027-02-01', to: '2027-02-15' });
  });

  it('ends at the previous month end when it is shorter', () => {
    expect(previousMonthSpan('2027-03-31')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(previousMonthSpan('2027-01-31')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
});

describe('percent change', () => {
  it('is null when the base is zero', () => {
    expect(changePct(100n, 0n)).toBeNull();
  });

  it('rounds to one decimal in both directions', () => {
    expect(changePct(110_000n, 100_000n)).toBe(10);
    expect(changePct(90_000n, 100_000n)).toBe(-10);
    expect(changePct(100_050n, 100_000n)).toBe(0.1);
    expect(changePct(99_950n, 100_000n)).toBe(-0.1);
  });
});

describe('category breakdown grouping', () => {
  const groups = Array.from({ length: 8 }, (_, i) => ({
    key: `c${i}`,
    amountCents: BigInt((i + 1) * 100),
    count: 1,
  }));

  it('keeps the top groups and folds the rest into Other', () => {
    const result = topWithOther(groups, 6);
    expect(result.map((g) => g.key)).toEqual(['c7', 'c6', 'c5', 'c4', 'c3', 'c2', null]);
    expect(result[6]).toEqual({ key: null, amountCents: 300n, count: 2 });
  });

  it('adds no Other bucket when everything fits', () => {
    expect(topWithOther(groups.slice(0, 3), 6)).toHaveLength(3);
  });
});

describe('widget isolation helpers', () => {
  it('rejects a slow widget with a timeout error', async () => {
    await expect(withTimeout(new Promise(() => undefined), 10)).rejects.toBeInstanceOf(
      WidgetTimeoutError,
    );
  });

  it('passes through a fast result', async () => {
    await expect(withTimeout(Promise.resolve('ok'), 1_000)).resolves.toBe('ok');
  });

  it('limits concurrency and keeps input order', async () => {
    let inFlight = 0;
    let peak = 0;
    const result = await mapWithConcurrency([5, 1, 4, 2, 3, 0], 2, async (n) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, n));
      inFlight--;
      return n * 10;
    });
    expect(result).toEqual([50, 10, 40, 20, 30, 0]);
    expect(peak).toBe(2);
  });

  it('shares one computation between widgets', async () => {
    let calls = 0;
    const shared = memo(async () => ++calls);
    await Promise.all([shared(), shared(), shared()]);
    expect(calls).toBe(1);
  });
});
