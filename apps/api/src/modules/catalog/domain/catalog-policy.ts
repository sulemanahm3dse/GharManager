import { type DateOnly, startOfMonth, yearMonthOf } from '@gharmanager/shared';

/** Custom (non-system) categories per household, among non-archived rows (doc 05 section 10). */
export const MAX_CUSTOM_CATEGORIES = 60;

export function canCreateCustomCategory(activeCustomCount: number): boolean {
  return activeCustomCount < MAX_CUSTOM_CATEGORIES;
}

/** Budgets from this month onward still depend on a category; older months are history. */
export function firstBlockingBudgetMonth(today: DateOnly): Date {
  return new Date(`${startOfMonth(yearMonthOf(today))}T00:00:00.000Z`);
}
