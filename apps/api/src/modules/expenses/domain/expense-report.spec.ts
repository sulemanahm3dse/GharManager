import { csvCell, csvRow, resolveReportRange, sharePercentages } from './expense-report';

describe('share percentages', () => {
  it('sums to 100 with remainder on the largest group', () => {
    const shares = sharePercentages(['1.00', '1.00', '1.00']);
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 10);
    expect(shares).toEqual([33.4, 33.3, 33.3]);
  });

  it('puts the remainder on the largest amount, not the first', () => {
    expect(sharePercentages(['1.00', '2.00', '2.01'])).toEqual([20, 39.9, 40.1]);
  });

  it('returns zeros for an empty total', () => {
    expect(sharePercentages(['0.00'])).toEqual([0]);
    expect(sharePercentages([])).toEqual([]);
  });
});

describe('report range', () => {
  it('defaults to month to date', () => {
    expect(resolveReportRange(undefined, undefined, '2027-03-17')).toEqual({
      from: '2027-03-01',
      to: '2027-03-17',
    });
  });

  it('keeps explicit bounds', () => {
    expect(resolveReportRange('2026-01-01', '2026-12-31', '2027-03-17')).toEqual({
      from: '2026-01-01',
      to: '2026-12-31',
    });
  });
});

describe('csv cells', () => {
  it('neutralizes formulas', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('+92300')).toBe("'+92300");
    expect(csvCell('@cmd')).toBe("'@cmd");
  });

  it('quotes separators and quotes', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvRow(['x', null, 'line\nbreak'])).toBe('x,,"line\nbreak"');
  });
});
