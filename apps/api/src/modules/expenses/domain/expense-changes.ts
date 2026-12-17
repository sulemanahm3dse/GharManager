/** Editable fields of an expense in API form (money as string, date as YYYY-MM-DD). */
export type ExpenseSnapshot = {
  amount: string;
  categoryId: string;
  expenseDate: string;
  paymentMethodId: string | null;
  paidByMemberId: string | null;
  description: string | null;
  notes: string | null;
};

export type ExpensePatch = Partial<{
  amount: string;
  categoryId: string;
  expenseDate: string;
  paymentMethodId: string | null;
  paidByMemberId: string | null;
  description: string | null;
  notes: string | null;
}>;

const FIELDS = [
  'amount',
  'categoryId',
  'expenseDate',
  'paymentMethodId',
  'paidByMemberId',
  'description',
  'notes',
] as const;

export function emptyToNull(value: string | null | undefined): string | null {
  return value === undefined || value === null || value === '' ? null : value;
}

/** Fields of `patch` whose value differs from `current`. Empty text clears to null. */
export function diffExpense(current: ExpenseSnapshot, patch: ExpensePatch): ExpensePatch {
  const changes: ExpensePatch = {};
  for (const field of FIELDS) {
    const raw = patch[field];
    if (raw === undefined) continue;
    const next = field === 'description' || field === 'notes' ? emptyToNull(raw) : raw;
    if (next !== current[field]) {
      (changes as Record<string, string | null>)[field] = next;
    }
  }
  return changes;
}

export function pickSnapshot(snapshot: ExpenseSnapshot, fields: readonly string[]) {
  const out: Record<string, string | null> = {};
  for (const f of fields) {
    out[f] = snapshot[f as keyof ExpenseSnapshot];
  }
  return out;
}
