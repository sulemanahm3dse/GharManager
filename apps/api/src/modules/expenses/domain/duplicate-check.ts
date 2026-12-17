import { type DateOnly } from '@gharmanager/shared';
import { addDays } from './expense-date';

/** BR-EXP-8: same amount and category, date within this many days either side. */
export const DUPLICATE_WINDOW_DAYS = 2;

export const MAX_DUPLICATE_CANDIDATES = 5;

export function duplicateWindow(expenseDate: string): { from: DateOnly; to: DateOnly } {
  return {
    from: addDays(expenseDate, -DUPLICATE_WINDOW_DAYS),
    to: addDays(expenseDate, DUPLICATE_WINDOW_DAYS),
  };
}

export function shouldCheckDuplicates(confirmDuplicate: boolean | undefined): boolean {
  return confirmDuplicate !== true;
}
