import {
  type DateOnly,
  type YearMonth,
  addMonths,
  endOfMonth,
  yearMonthOf,
} from '@gharmanager/shared';

/** BR-DT-4: expense dates may not be older than 12 months. */
export const MAX_EXPENSE_AGE_MONTHS = 12;

/** Report ranges (EXP-07, EXP-08) are capped at 5 years. */
export const MAX_REPORT_RANGE_YEARS = 5;

export type ExpenseDateIssue = 'DATE_IN_FUTURE' | 'DATE_TOO_OLD';

export function addDays(date: string, days: number): DateOnly {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10) as DateOnly;
}

/** Same day `months` later (negative for earlier), clamped to the target month's last day. */
export function shiftMonths(date: string, months: number): DateOnly {
  const target: YearMonth = addMonths(yearMonthOf(date as DateOnly), months);
  const lastDay = endOfMonth(target);
  const day = date.slice(8, 10);
  return (day > lastDay.slice(8, 10) ? lastDay : `${target}-${day}`) as DateOnly;
}

export function oldestAllowedExpenseDate(today: string): DateOnly {
  return shiftMonths(today, -MAX_EXPENSE_AGE_MONTHS);
}

/** BR-DT-4 against the household's local "today". */
export function expenseDateIssue(date: string, today: string): ExpenseDateIssue | null {
  if (date > today) return 'DATE_IN_FUTURE';
  if (date < oldestAllowedExpenseDate(today)) return 'DATE_TOO_OLD';
  return null;
}

export function isRangeWithinYears(from: string, to: string, years: number): boolean {
  return from <= to && to <= shiftMonths(from, years * 12);
}

export function toDbDate(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

export function fromDbDate(date: Date): DateOnly {
  return date.toISOString().slice(0, 10) as DateOnly;
}
