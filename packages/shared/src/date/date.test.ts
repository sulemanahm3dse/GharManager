import { describe, expect, it } from 'vitest';
import { addMonths, endOfMonth, parseYearMonth, startOfMonth } from './index';

describe('date helpers', () => {
  it('computes month bounds', () => {
    const ym = parseYearMonth('2024-02');
    expect(startOfMonth(ym)).toBe('2024-02-01');
    expect(endOfMonth(ym)).toBe('2024-02-29');
    expect(addMonths(ym, 1)).toBe('2024-03');
  });
});
