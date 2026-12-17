import {
  CUSTOM_REMINDER_HORIZON_DAYS,
  type MaintenanceRecurrenceUnit,
  type DateOnly,
} from '@gharmanager/shared';
import { addDays } from '../../expenses/domain/expense-date';
import { addRecurrenceUnits } from '../../maintenance/domain/next-due';
import { addDaysToDateOnly } from '../services/reminder-time';

/** Local calendar date of a fireAt timestamp in UTC (matches fireAtKarachi day). */
export function dateOnlyFromFireAt(fireAt: Date): DateOnly {
  return fireAt.toISOString().slice(0, 10) as DateOnly;
}

/**
 * Seed occurrence timestamps for a custom reminder within the 35-day horizon.
 * One-off: only fireAt. Recurring: fireAt then +every units until horizon end.
 */
export function customOccurrenceTimes(
  fireAt: Date,
  recurrence: { unit: MaintenanceRecurrenceUnit; every: number } | null,
  today: string,
): Date[] {
  const horizonEnd = addDaysToDateOnly(today, CUSTOM_REMINDER_HORIZON_DAYS);
  const times: Date[] = [];

  if (!recurrence) {
    if (dateOnlyFromFireAt(fireAt) <= horizonEnd) times.push(fireAt);
    return times;
  }

  let cursor = fireAt;
  let guard = 0;
  while (guard < 400) {
    const day = dateOnlyFromFireAt(cursor);
    if (day > horizonEnd) break;
    if (day >= today || cursor >= fireAt) {
      times.push(new Date(cursor));
    }
    const nextDay = addRecurrenceUnits(day, recurrence.unit, recurrence.every, null);
    // Preserve time-of-day from original fireAt
    const timePart = fireAt.toISOString().slice(10);
    cursor = new Date(`${nextDay}${timePart}`);
    if (cursor.getTime() <= fireAt.getTime() && guard > 0) {
      // safety if arithmetic stalls
      cursor = new Date(fireAt.getTime() + (guard + 1) * 24 * 60 * 60 * 1000);
    }
    guard += 1;
  }
  return times;
}

export function assertFireAtValid(fireAt: Date, now: Date): 'FIRE_TIME_INVALID' | null {
  const min = new Date(now.getTime() + 60_000);
  const max = addDays(now.toISOString().slice(0, 10), 365 * 2);
  const maxDate = new Date(`${max}T23:59:59.999Z`);
  if (fireAt < min || fireAt > maxDate) return 'FIRE_TIME_INVALID';
  return null;
}
