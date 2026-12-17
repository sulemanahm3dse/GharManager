import { describe, expect, it } from 'vitest';
import {
  addMoney,
  assertExpenseAmount,
  compareMoney,
  normalizeMoney,
  parseMoney,
  subtractMoney,
} from './index';

describe('money helpers', () => {
  it('normalizes to two decimal places', () => {
    expect(normalizeMoney('1500')).toBe('1500.00');
    expect(normalizeMoney('1500.5')).toBe('1500.50');
    expect(normalizeMoney('0.1')).toBe('0.10');
  });

  it('adds and subtracts without floats', () => {
    expect(addMoney('10.10', '0.20')).toBe('10.30');
    expect(subtractMoney('10.00', '0.01')).toBe('9.99');
    expect(addMoney('0.01', '0.02')).toBe('0.03');
  });

  it('compares correctly', () => {
    expect(compareMoney('79.90', '80.00')).toBe(-1);
    expect(compareMoney('100.00', '100.00')).toBe(0);
    expect(compareMoney('100.01', '100.00')).toBe(1);
  });

  it('rejects invalid and out-of-range expense amounts', () => {
    expect(() => parseMoney('1.234')).toThrow();
    expect(() => parseMoney('abc')).toThrow();
    expect(() => assertExpenseAmount('0')).toThrow();
    expect(() => assertExpenseAmount('100000000.00')).toThrow();
    expect(assertExpenseAmount('99.99')).toBe('99.99');
  });
});
