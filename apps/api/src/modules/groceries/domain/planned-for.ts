import { type DateOnly } from '@gharmanager/shared';
import { shiftMonths } from '../../expenses/domain/expense-date';

export type PlannedForIssue = 'DATE_IN_PAST' | 'DATE_TOO_FAR';

/** plannedFor: today or later, within 1 year. */
export function plannedForIssue(date: string, today: string): PlannedForIssue | null {
  if (date < today) return 'DATE_IN_PAST';
  const max = shiftMonths(today as DateOnly, 12);
  if (date > max) return 'DATE_TOO_FAR';
  return null;
}
