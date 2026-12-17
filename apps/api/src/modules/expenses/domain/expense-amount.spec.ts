import { expenseAmountIssue, fromCents, toCents } from './expense-amount';

describe('expense amount (BR-MNY)', () => {
  it('accepts positive amounts within limits', () => {
    expect(expenseAmountIssue('0.01')).toBeNull();
    expect(expenseAmountIssue('1500')).toBeNull();
    expect(expenseAmountIssue('99999999.99')).toBeNull();
  });

  it('maps failures to error codes', () => {
    expect(expenseAmountIssue('0')).toBe('AMOUNT_INVALID');
    expect(expenseAmountIssue('-5')).toBe('AMOUNT_INVALID');
    expect(expenseAmountIssue('abc')).toBe('AMOUNT_INVALID');
    expect(expenseAmountIssue('1.005')).toBe('AMOUNT_PRECISION');
    expect(expenseAmountIssue('100000000.00')).toBe('AMOUNT_TOO_LARGE');
  });

  it('converts to and from cents without floating point', () => {
    expect(toCents('12500.50')).toBe(1250050n);
    expect(toCents('0.1')).toBe(10n);
    expect(fromCents(1250050n)).toBe('12500.50');
    expect(fromCents(5n)).toBe('0.05');
    expect(fromCents(-150n)).toBe('-1.50');
  });
});
