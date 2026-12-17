import { diffExpense, pickSnapshot, type ExpenseSnapshot } from './expense-changes';
import { isLinkedExpense, linkedVoidAction, lockedFieldsChanged } from './linked-expense';

const current: ExpenseSnapshot = {
  amount: '1500.00',
  categoryId: 'c1',
  expenseDate: '2027-03-01',
  paymentMethodId: null,
  paidByMemberId: 'm1',
  description: 'Milk',
  notes: null,
};

describe('expense changes', () => {
  it('returns only fields that differ', () => {
    expect(diffExpense(current, { amount: '1500.00', categoryId: 'c2' })).toEqual({
      categoryId: 'c2',
    });
  });

  it('treats empty text as clearing to null', () => {
    expect(diffExpense(current, { description: '' })).toEqual({ description: null });
    expect(diffExpense(current, { notes: '' })).toEqual({});
  });

  it('detects explicit nulls', () => {
    expect(diffExpense(current, { paidByMemberId: null })).toEqual({ paidByMemberId: null });
  });

  it('picks before values for audit', () => {
    expect(pickSnapshot(current, ['amount', 'notes'])).toEqual({ amount: '1500.00', notes: null });
  });
});

describe('linked expenses (BR-EXP-7)', () => {
  it('identifies linked sources', () => {
    expect(isLinkedExpense('MANUAL')).toBe(false);
    expect(isLinkedExpense('RECURRING')).toBe(true);
  });

  it('allows description and notes only', () => {
    expect(lockedFieldsChanged(['description', 'notes'])).toEqual([]);
    expect(lockedFieldsChanged(['amount', 'notes', 'expenseDate'])).toEqual([
      'amount',
      'expenseDate',
    ]);
  });

  it('points to the source action for voids', () => {
    expect(linkedVoidAction('UTILITY_PAYMENT')).toBe('VOID_UTILITY_PAYMENT');
    expect(linkedVoidAction('RECURRING')).toBe('UNCONFIRM_OCCURRENCE');
    expect(linkedVoidAction('MANUAL')).toBeNull();
  });
});
