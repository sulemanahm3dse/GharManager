import { toCents } from '../../expenses/domain/expense-amount';
import {
  allocationExcess,
  budgetStatus,
  elapsedFraction,
  isBudgetMonthEditable,
  suggestedLimitCents,
  suggestionWindow,
  summarizeBudget,
  utilizationPct,
} from './budget-math';

const LIMIT = toCents('1000.00');

describe('BR-BUD-3 status thresholds', () => {
  it.each([
    ['0.00', 'OK'],
    ['799.00', 'OK'],
    ['799.99', 'OK'],
    ['800.00', 'WARNING'],
    ['999.00', 'WARNING'],
    ['999.99', 'WARNING'],
    ['1000.00', 'EXCEEDED'],
    ['1500.00', 'EXCEEDED'],
  ])('spent %s of 1000.00 is %s', (spent, status) => {
    expect(budgetStatus(toCents(spent), LIMIT)).toBe(status);
  });

  it('treats a zero limit as exceeded only once something is spent', () => {
    expect(budgetStatus(0n, 0n)).toBe('OK');
    expect(budgetStatus(1n, 0n)).toBe('EXCEEDED');
  });
});

describe('utilization percentage', () => {
  it('shows one decimal at the boundaries', () => {
    expect(utilizationPct(toCents('799.00'), LIMIT)).toBe(79.9);
    expect(utilizationPct(toCents('800.00'), LIMIT)).toBe(80);
    expect(utilizationPct(toCents('1000.00'), LIMIT)).toBe(100);
  });

  it('truncates so the figure never reaches a threshold before the status', () => {
    expect(utilizationPct(toCents('799.99'), LIMIT)).toBe(79.9);
    expect(budgetStatus(toCents('799.99'), LIMIT)).toBe('OK');
    expect(utilizationPct(toCents('999.99'), LIMIT)).toBe(99.9);
  });

  it('is null for a zero limit', () => {
    expect(utilizationPct(5n, 0n)).toBeNull();
  });
});

describe('BR-BUD-2 allocation', () => {
  it('allows limits that sum to exactly the total', () => {
    expect(allocationExcess('1000.00', ['400.00', '600.00'])).toBeNull();
  });

  it('allows an empty allocation and a zero budget', () => {
    expect(allocationExcess('1000.00', [])).toBeNull();
    expect(allocationExcess('0.00', ['0.00', '0.00'])).toBeNull();
  });

  it('reports total, allocated, and excess when limits exceed the total', () => {
    expect(allocationExcess('1000.00', ['400.00', '600.01'])).toEqual({
      total: '1000.00',
      allocated: '1000.01',
      excess: '0.01',
    });
  });

  it('uses exact decimal arithmetic', () => {
    expect(allocationExcess('0.30', ['0.10', '0.20'])).toBeNull();
  });
});

describe('A30 editable months', () => {
  const today = '2027-03-17';

  it('allows the current month through 12 months ahead', () => {
    expect(isBudgetMonthEditable('2027-03', today)).toBe(true);
    expect(isBudgetMonthEditable('2028-03', today)).toBe(true);
  });

  it('rejects past months and months beyond the window', () => {
    expect(isBudgetMonthEditable('2027-02', today)).toBe(false);
    expect(isBudgetMonthEditable('2028-04', today)).toBe(false);
  });
});

describe('elapsed fraction', () => {
  it('is days elapsed over days in the current month', () => {
    expect(elapsedFraction('2027-02', '2027-02-14')).toBe(0.5);
  });

  it('is null for other months', () => {
    expect(elapsedFraction('2027-03', '2027-02-14')).toBeNull();
  });
});

describe('A33 suggestions', () => {
  it('uses the three complete months before the target', () => {
    expect(suggestionWindow('2026-10', '2027-03-17')).toEqual({ from: '2026-07', to: '2026-09' });
  });

  it('never includes the current or a future month', () => {
    expect(suggestionWindow('2027-03', '2027-03-17')).toEqual({ from: '2026-12', to: '2027-02' });
    expect(suggestionWindow('2027-06', '2027-03-17')).toEqual({ from: '2026-12', to: '2027-02' });
  });

  it('rounds the monthly average up to the nearest 500', () => {
    expect(suggestedLimitCents(toCents('30000.00'), 3)).toBe(toCents('10000.00'));
    expect(suggestedLimitCents(toCents('30001.00'), 3)).toBe(toCents('10500.00'));
    expect(suggestedLimitCents(toCents('0.03'), 3)).toBe(toCents('500.00'));
    expect(suggestedLimitCents(0n, 3)).toBe(0n);
  });
});

describe('budget summary', () => {
  it('computes totals, unallocated, and spending outside limited categories', () => {
    const summary = summarizeBudget({
      totalAmount: '10000.00',
      lines: [
        { categoryId: 'groceries', name: 'Groceries', archived: false, limit: '5000.00', rolloverEnabled: false },
        { categoryId: 'fuel', name: 'Fuel', archived: true, limit: '0.00', rolloverEnabled: false },
      ],
      spentByCategory: new Map([
        ['groceries', toCents('4000.00')],
        ['dining', toCents('1000.00')],
      ]),
    });

    expect(summary).toMatchObject({
      totalAmount: '10000.00',
      allocatedAmount: '5000.00',
      unallocatedAmount: '5000.00',
      spentTotal: '5000.00',
      remaining: '5000.00',
      utilizationPct: 50,
      status: 'OK',
      noLimitSpent: '1000.00',
    });
    expect(summary.categories).toEqual([
      expect.objectContaining({
        categoryId: 'groceries',
        spent: '4000.00',
        remaining: '1000.00',
        utilizationPct: 80,
        status: 'WARNING',
      }),
      expect.objectContaining({
        categoryId: 'fuel',
        archived: true,
        spent: '0.00',
        utilizationPct: null,
        status: 'OK',
      }),
    ]);
  });

  it('shows negative remaining when over budget', () => {
    const summary = summarizeBudget({
      totalAmount: '100.00',
      lines: [],
      spentByCategory: new Map([['x', toCents('150.00')]]),
    });
    expect(summary.remaining).toBe('-50.00');
    expect(summary.status).toBe('EXCEEDED');
    expect(summary.noLimitSpent).toBe('150.00');
  });
});
