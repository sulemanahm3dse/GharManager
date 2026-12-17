import {
  type DateOnly,
  type MaintenanceRecurrenceBasis,
  type MaintenanceRecurrenceUnit,
  type YearMonth,
  addMonths,
  endOfMonth,
  yearMonthOf,
} from '@gharmanager/shared';
import { addDays } from '../../expenses/domain/expense-date';

export type RecurrenceFields = {
  unit: MaintenanceRecurrenceUnit;
  every: number;
  basis: MaintenanceRecurrenceBasis;
  anchorDay: number | null;
  previousDue: string;
};

function dayOf(date: string): number {
  return Number(date.slice(8, 10));
}

function clampedDay(month: YearMonth, day: number): DateOnly {
  const last = endOfMonth(month);
  return day >= dayOf(last) ? last : (`${month}-${String(day).padStart(2, '0')}` as DateOnly);
}

/** Add `every` units to a date; MONTH/YEAR clamp to month end. */
export function addRecurrenceUnits(
  date: string,
  unit: MaintenanceRecurrenceUnit,
  every: number,
  anchorDay?: number | null,
): DateOnly {
  switch (unit) {
    case 'DAY':
      return addDays(date, every);
    case 'WEEK':
      return addDays(date, every * 7);
    case 'MONTH': {
      const day = anchorDay ?? dayOf(date);
      return clampedDay(addMonths(yearMonthOf(date as DateOnly), every), day);
    }
    case 'YEAR': {
      const day = anchorDay ?? dayOf(date);
      return clampedDay(addMonths(yearMonthOf(date as DateOnly), every * 12), day);
    }
  }
}

/**
 * Diagram 44: next due after a completion.
 * FROM_COMPLETION: completedOn + every units.
 * FIXED: first series date (from previousDue + k*every) strictly after completedOn.
 */
export function computeNextDue(fields: RecurrenceFields, completedOn: string): DateOnly {
  if (fields.basis === 'FROM_COMPLETION') {
    // Use completedOn's day as the new base (doc examples: 5 Apr + 3 months → 5 Jul).
    return addRecurrenceUnits(completedOn, fields.unit, fields.every, null);
  }

  let k = 1;
  // Safety bound: skip at most ~50 intervals when catching up after long delays.
  while (k <= 50) {
    const candidate = addRecurrenceUnits(
      fields.previousDue,
      fields.unit,
      fields.every * k,
      fields.anchorDay,
    );
    if (candidate > completedOn) return candidate;
    k += 1;
  }
  return addRecurrenceUnits(fields.previousDue, fields.unit, fields.every * k, fields.anchorDay);
}

export function daysUntil(dueDate: string, today: string): number {
  return Math.round(
    (Date.parse(`${dueDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / (24 * 60 * 60 * 1000),
  );
}

export function isOverdue(status: string, dueDate: string, today: string): boolean {
  return status === 'PENDING' && dueDate < today;
}

/** dueDate: not older than 1 year, not more than 5 years ahead. */
export type DueDateIssue = 'DATE_TOO_OLD' | 'DATE_TOO_FAR';

export function maintenanceDueDateIssue(date: string, today: string): DueDateIssue | null {
  const oldest = addDays(today, -365);
  // approx 5 years ahead
  const newest = addMonths(yearMonthOf(today as DateOnly), 60);
  const newestDay = clampedDay(newest, dayOf(today as DateOnly));
  if (date < oldest) return 'DATE_TOO_OLD';
  if (date > newestDay) return 'DATE_TOO_FAR';
  return null;
}

export function anchorDayFromDue(dueDate: string, unit: MaintenanceRecurrenceUnit | null): number | null {
  if (unit === 'MONTH' || unit === 'YEAR') return dayOf(dueDate);
  return null;
}
