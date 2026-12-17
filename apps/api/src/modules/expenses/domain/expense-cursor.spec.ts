import { decodeExpenseCursor, encodeExpenseCursor } from './expense-cursor';

const cursor = {
  sort: 'date_desc' as const,
  expenseDate: '2027-03-01',
  amount: '1500.00',
  id: '01936f6e-1c2a-7c3b-8d4e-5f6a7b8c9d0e',
};

describe('expense cursor', () => {
  it('round-trips', () => {
    expect(decodeExpenseCursor(encodeExpenseCursor(cursor), 'date_desc')).toEqual(cursor);
  });

  it('rejects a cursor from another sort', () => {
    expect(decodeExpenseCursor(encodeExpenseCursor(cursor), 'amount_desc')).toBeNull();
  });

  it('rejects garbage', () => {
    expect(decodeExpenseCursor('not-a-cursor', 'date_desc')).toBeNull();
    const bad = Buffer.from(JSON.stringify(['date_desc', 'x', '1', 'y'])).toString('base64url');
    expect(decodeExpenseCursor(bad, 'date_desc')).toBeNull();
  });
});
