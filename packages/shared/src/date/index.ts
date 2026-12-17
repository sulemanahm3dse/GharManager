/** Business dates use Asia/Karachi calendar days. */

export const DEFAULT_TIMEZONE = 'Asia/Karachi';

export type DateOnly = string & { readonly __brand: 'DateOnly' };
export type YearMonth = string & { readonly __brand: 'YearMonth' };

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_MONTH_RE = /^\d{4}-\d{2}$/;

export function isDateOnly(value: string): value is DateOnly {
  if (!DATE_ONLY_RE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseDateOnly(value: string): DateOnly {
  if (!isDateOnly(value)) {
    throw new Error(`Invalid date: ${value}`);
  }
  return value;
}

export function isYearMonth(value: string): value is YearMonth {
  if (!YEAR_MONTH_RE.test(value)) return false;
  const month = Number(value.slice(5, 7));
  return month >= 1 && month <= 12;
}

export function parseYearMonth(value: string): YearMonth {
  if (!isYearMonth(value)) {
    throw new Error(`Invalid year-month: ${value}`);
  }
  return value;
}

/** Returns YYYY-MM-DD for "today" in the given IANA timezone. */
export function todayInTimezone(now: Date = new Date(), timeZone = DEFAULT_TIMEZONE): DateOnly {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  if (!year || !month || !day) {
    throw new Error('Failed to format today in timezone');
  }
  return `${year}-${month}-${day}` as DateOnly;
}

export function yearMonthOf(date: DateOnly): YearMonth {
  return date.slice(0, 7) as YearMonth;
}

export function startOfMonth(yearMonth: YearMonth): DateOnly {
  return `${yearMonth}-01` as DateOnly;
}

export function endOfMonth(yearMonth: YearMonth): DateOnly {
  const [y, m] = yearMonth.split('-').map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${yearMonth}-${String(lastDay).padStart(2, '0')}` as DateOnly;
}

export function addMonths(yearMonth: YearMonth, delta: number): YearMonth {
  const [y, m] = yearMonth.split('-').map(Number) as [number, number];
  const date = new Date(Date.UTC(y, m - 1 + delta, 1));
  const yy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${yy}-${mm}` as YearMonth;
}
