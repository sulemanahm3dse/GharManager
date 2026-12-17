import { DEFAULT_TIMEZONE, type DateOnly } from '@gharmanager/shared';

export { DEFAULT_TIMEZONE };

/** Add signed day delta to a YYYY-MM-DD string (UTC calendar arithmetic). */
export function addDaysToDateOnly(date: string, delta: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const utc = new Date(Date.UTC(y, m - 1, d + delta));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}` as DateOnly;
}
