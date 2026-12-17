import { type ExpenseSourceType } from '@gharmanager/shared';

/** BR-EXP-7: fields owned by the source record of a linked expense. */
export const LINKED_LOCKED_FIELDS = [
  'amount',
  'categoryId',
  'expenseDate',
  'paymentMethodId',
  'paidByMemberId',
] as const;

export function isLinkedExpense(sourceType: ExpenseSourceType): boolean {
  return sourceType !== 'MANUAL';
}

export function lockedFieldsChanged(changedFields: readonly string[]): string[] {
  return changedFields.filter((f) => (LINKED_LOCKED_FIELDS as readonly string[]).includes(f));
}

/** Source action the client should use instead of voiding a linked expense directly. */
export function linkedVoidAction(sourceType: ExpenseSourceType): string | null {
  switch (sourceType) {
    case 'UTILITY_PAYMENT':
      return 'VOID_UTILITY_PAYMENT';
    case 'RECURRING':
      return 'UNCONFIRM_OCCURRENCE';
    case 'GROCERY_TRIP':
      return 'REOPEN_SHOPPING_LIST';
    case 'MAINTENANCE':
      return 'VOID_MAINTENANCE_COMPLETION';
    case 'MANUAL':
      return null;
  }
}
