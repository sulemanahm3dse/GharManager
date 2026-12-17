import {
  type DashboardWidgetKey,
  type DateOnly,
  addMonths,
  startOfMonth,
  yearMonthOf,
} from '@gharmanager/shared';
import { shiftMonths } from '../../expenses/domain/expense-date';

/** Widgets whose roadmap phase has shipped; the default set when `widgets` is omitted. */
export const SHIPPED_WIDGETS: readonly DashboardWidgetKey[] = [
  'spentThisMonth',
  'categoryBreakdown',
  'monthOverMonth',
  'budget',
  'upcomingBills',
  'outstandingTotal',
  'needsConfirmation',
  'recentTransactions',
  'attention',
  'unreadNotifications',
  'groceries',
  'maintenance',
  'upcomingReminders',
];

/** Maintenance widget: due within this many days (plus overdue). */
export const MAINTENANCE_WIDGET_AHEAD_DAYS = 14;

/** Open bills overdue or due within this many days (doc 11). */
export const UPCOMING_BILLS_AHEAD_DAYS = 14;

/** Doc 11 workflow 52 */
export const WIDGET_TIMEOUT_MS = 2_000;
export const WIDGET_CONCURRENCY = 4;
export const CATEGORY_BREAKDOWN_TOP = 6;
export const NEEDS_CONFIRMATION_AHEAD_DAYS = 7;
export const NEEDS_CONFIRMATION_SHOWN = 5;
export const RECENT_TRANSACTIONS = 10;
export const BUDGET_TOP_CATEGORIES = 3;

/** BR-RPT-1: every figure is labelled with the metric it shows. */
export const WIDGET_METRICS: Record<DashboardWidgetKey, string | null> = {
  spentThisMonth: 'Spent',
  categoryBreakdown: 'Spent',
  monthOverMonth: 'Spent',
  budget: 'Spent',
  upcomingBills: 'Outstanding',
  outstandingTotal: 'Outstanding',
  needsConfirmation: 'Planned',
  recentTransactions: 'Spent',
  attention: null,
  groceries: 'Spent',
  maintenance: null,
  upcomingReminders: null,
  unreadNotifications: null,
};

export type WidgetResult =
  | { status: 'ok'; metric: string | null; data: unknown }
  | { status: 'error'; metric: string | null };

export class WidgetTimeoutError extends Error {
  constructor(ms: number) {
    super(`Widget timed out after ${ms} ms`);
    this.name = 'WidgetTimeoutError';
  }
}

export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new WidgetTimeoutError(ms)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** Run `fn` over `items` with at most `limit` in flight; results keep input order. */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** Lazily computed value shared by several widgets in one request. */
export function memo<T>(fn: () => Promise<T>): () => Promise<T> {
  let value: Promise<T> | undefined;
  return () => (value ??= fn());
}

export type AmountGroup = { key: string; amountCents: bigint; count: number };

/** Largest `top` groups plus one "Other" bucket (key null) for the rest. */
export function topWithOther(
  groups: readonly AmountGroup[],
  top: number,
): Array<{ key: string | null; amountCents: bigint; count: number }> {
  const sorted = [...groups].sort((a, b) =>
    b.amountCents > a.amountCents ? 1 : b.amountCents < a.amountCents ? -1 : a.key.localeCompare(b.key),
  );
  const head = sorted.slice(0, top);
  const rest = sorted.slice(top);
  if (rest.length === 0) return head;
  return [
    ...head,
    {
      key: null,
      amountCents: rest.reduce((sum, g) => sum + g.amountCents, 0n),
      count: rest.reduce((sum, g) => sum + g.count, 0),
    },
  ];
}

/**
 * BR-RPT-4: the same day-of-month span of the previous month. If today is the 31st and last
 * month had 30 days, the span ends on that month's last day.
 */
export function previousMonthSpan(today: string): { from: DateOnly; to: DateOnly } {
  return {
    from: startOfMonth(addMonths(yearMonthOf(today as DateOnly), -1)),
    to: shiftMonths(today, -1),
  };
}

/** Percent change with one decimal; null when the base is 0. */
export function changePct(currentCents: bigint, previousCents: bigint): number | null {
  if (previousCents === 0n) return null;
  const diff = currentCents - previousCents;
  const negative = diff < 0n;
  const abs = negative ? -diff : diff;
  const tenths = (abs * 2000n + previousCents) / (2n * previousCents);
  return (negative ? -Number(tenths) : Number(tenths)) / 10;
}
