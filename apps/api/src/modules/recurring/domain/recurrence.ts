import {
  type DateOnly,
  type RecurringFrequency,
  type YearMonth,
  addMonths,
  endOfMonth,
  yearMonthOf,
} from '@gharmanager/shared';
import { addDays } from '../../expenses/domain/expense-date';

/** BR-REC-2: planned occurrences are generated up to 35 days ahead. */
export const RECURRING_HORIZON_DAYS = 35;

/** Doc 05 workflow 8: fewer than 50 active rules per household. */
export const MAX_ACTIVE_RECURRING_RULES = 50;

/** Planned occurrences embedded in a rule response. */
export const NEXT_OCCURRENCES_SHOWN = 3;

export type RecurrenceSchedule = {
  frequency: RecurringFrequency;
  intervalCount: number;
  dayOfMonth: number | null;
  weekday: number | null;
  startDate: string;
  endDate: string | null;
};

export type ScheduleInput = {
  frequency: RecurringFrequency;
  intervalCount?: number;
  dayOfMonth?: number | null;
  weekday?: number | null;
  startDate: string;
  endDate?: string | null;
};

export type SchedulePatch = Partial<{
  frequency: RecurringFrequency;
  intervalCount: number;
  dayOfMonth: number | null;
  weekday: number | null;
  startDate: string;
  endDate: string | null;
}>;

export type RecurrenceIssueField = 'dayOfMonth' | 'weekday' | 'endDate' | 'intervalCount';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

function dayOf(date: string): number {
  return Number(date.slice(8, 10));
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MS_PER_DAY);
}

function monthsBetween(from: YearMonth, to: YearMonth): number {
  const [fy, fm] = from.split('-').map(Number) as [number, number];
  const [ty, tm] = to.split('-').map(Number) as [number, number];
  return (ty - fy) * 12 + (tm - fm);
}

/** BR-REC-3: day `day` of `month`, clamped to the month's last day. */
export function clampedDay(month: YearMonth, day: number): DateOnly {
  const last = endOfMonth(month);
  return day >= dayOf(last) ? last : (`${month}-${String(day).padStart(2, '0')}` as DateOnly);
}

/** Field that makes the schedule invalid, or null (doc 05 workflow 8 validation). */
export function recurrenceIssue(s: ScheduleInput): RecurrenceIssueField | null {
  const interval = s.intervalCount ?? 1;
  if (!Number.isInteger(interval) || interval < 1 || interval > 12) return 'intervalCount';
  if (s.frequency !== 'MONTHLY' && s.dayOfMonth != null) return 'dayOfMonth';
  if (s.frequency !== 'WEEKLY' && s.weekday != null) return 'weekday';
  if (s.dayOfMonth != null && (s.dayOfMonth < 1 || s.dayOfMonth > 31)) return 'dayOfMonth';
  if (s.weekday != null && (s.weekday < 0 || s.weekday > 6)) return 'weekday';
  if (s.endDate && s.endDate < s.startDate) return 'endDate';
  return null;
}

/**
 * Stored schedule with defaults applied: MONTHLY defaults `dayOfMonth` to the start date's day,
 * WEEKLY defaults `weekday` to the start date's weekday, YEARLY uses month and day of `startDate`.
 */
export function resolveSchedule(s: ScheduleInput): RecurrenceSchedule {
  return {
    frequency: s.frequency,
    intervalCount: s.intervalCount ?? 1,
    dayOfMonth: s.frequency === 'MONTHLY' ? (s.dayOfMonth ?? dayOf(s.startDate)) : null,
    weekday: s.frequency === 'WEEKLY' ? (s.weekday ?? weekdayOf(s.startDate)) : null,
    startDate: s.startDate,
    endDate: s.endDate ?? null,
  };
}

/** Apply a REC-03 patch. Day fields inherited from a different frequency are dropped, not rejected. */
export function mergeSchedule(current: RecurrenceSchedule, patch: SchedulePatch): ScheduleInput {
  const frequency = patch.frequency ?? current.frequency;
  const frequencyChanged = frequency !== current.frequency;
  return {
    frequency,
    intervalCount: patch.intervalCount ?? current.intervalCount,
    dayOfMonth:
      patch.dayOfMonth !== undefined ? patch.dayOfMonth : frequencyChanged ? null : current.dayOfMonth,
    weekday: patch.weekday !== undefined ? patch.weekday : frequencyChanged ? null : current.weekday,
    startDate: patch.startDate ?? current.startDate,
    endDate: patch.endDate !== undefined ? patch.endDate : current.endDate,
  };
}

export function sameSchedule(a: RecurrenceSchedule, b: RecurrenceSchedule): boolean {
  return (
    a.frequency === b.frequency &&
    a.intervalCount === b.intervalCount &&
    a.dayOfMonth === b.dayOfMonth &&
    a.weekday === b.weekday &&
    a.startDate === b.startDate &&
    a.endDate === b.endDate
  );
}

/** Scheduled dates within `[from, to]`, never before `startDate` or after `endDate` (BR-REC-2, BR-REC-3). */
export function occurrenceDates(s: RecurrenceSchedule, from: string, to: string): DateOnly[] {
  const lo = from > s.startDate ? from : s.startDate;
  const hi = s.endDate && s.endDate < to ? s.endDate : to;
  if (lo > hi) return [];

  const dates: DateOnly[] = [];
  if (s.frequency === 'WEEKLY') {
    const weekday = s.weekday ?? weekdayOf(s.startDate);
    const first = addDays(s.startDate, (weekday - weekdayOf(s.startDate) + 7) % 7);
    const step = 7 * s.intervalCount;
    const skip = Math.max(0, Math.ceil(daysBetween(first, lo) / step));
    for (let d = addDays(first, skip * step); d <= hi; d = addDays(d, step)) {
      if (d >= lo) dates.push(d);
    }
    return dates;
  }

  const stepMonths = s.frequency === 'MONTHLY' ? s.intervalCount : 12 * s.intervalCount;
  const day = s.frequency === 'MONTHLY' ? (s.dayOfMonth ?? dayOf(s.startDate)) : dayOf(s.startDate);
  const anchor = yearMonthOf(s.startDate as DateOnly);
  const skip = Math.max(0, Math.floor(monthsBetween(anchor, yearMonthOf(lo as DateOnly)) / stepMonths));
  for (let k = skip; ; k++) {
    const d = clampedDay(addMonths(anchor, k * stepMonths), day);
    if (d > hi) break;
    if (d >= lo) dates.push(d);
  }
  return dates;
}

/** Dates to generate for a rule starting from `from` (today on create and resume). */
export function plannedDatesFrom(s: RecurrenceSchedule, from: string, today: string): DateOnly[] {
  return occurrenceDates(s, from, addDays(today, RECURRING_HORIZON_DAYS));
}

/** BR-REC-8: "future" planned occurrences are those strictly after today. */
export function firstFutureDate(today: string): DateOnly {
  return addDays(today, 1);
}

export type RuleStatus = 'ACTIVE' | 'PAUSED' | 'ENDED';
export type RuleAction = 'pause' | 'resume' | 'end';

/** REC-04 lifecycle; null means the transition is not allowed (409 INVALID_STATE). */
export function lifecycleTarget(status: RuleStatus, action: RuleAction): RuleStatus | null {
  switch (action) {
    case 'pause':
      return status === 'ACTIVE' ? 'PAUSED' : null;
    case 'resume':
      return status === 'PAUSED' ? 'ACTIVE' : null;
    case 'end':
      return status === 'ENDED' ? null : 'ENDED';
  }
}

export function canCreateActiveRule(activeCount: number): boolean {
  return activeCount < MAX_ACTIVE_RECURRING_RULES;
}
