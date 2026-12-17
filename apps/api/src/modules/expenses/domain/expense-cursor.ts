export type ExpenseSort = 'date_desc' | 'date_asc' | 'amount_desc';

export type ExpenseCursor = {
  sort: ExpenseSort;
  expenseDate: string;
  amount: string;
  id: string;
};

export function encodeExpenseCursor(cursor: ExpenseCursor): string {
  const tuple = [cursor.sort, cursor.expenseDate, cursor.amount, cursor.id];
  return Buffer.from(JSON.stringify(tuple), 'utf8').toString('base64url');
}

/** Returns null for malformed cursors or cursors issued for a different sort. */
export function decodeExpenseCursor(raw: string, sort: ExpenseSort): ExpenseCursor | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (!Array.isArray(parsed) || parsed.length !== 4) return null;
    const [s, expenseDate, amount, id] = parsed as unknown[];
    if (
      s !== sort ||
      typeof expenseDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(expenseDate) ||
      typeof amount !== 'string' ||
      !/^\d+\.\d{2}$/.test(amount) ||
      typeof id !== 'string' ||
      !/^[0-9a-f-]{36}$/i.test(id)
    ) {
      return null;
    }
    return { sort, expenseDate, amount, id };
  } catch {
    return null;
  }
}
