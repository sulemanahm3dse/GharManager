import { z } from 'zod';

export const DASHBOARD_WIDGET_KEYS = [
  'spentThisMonth',
  'categoryBreakdown',
  'monthOverMonth',
  'budget',
  'upcomingBills',
  'outstandingTotal',
  'needsConfirmation',
  'recentTransactions',
  'attention',
  'groceries',
  'maintenance',
  'upcomingReminders',
  'unreadNotifications',
] as const;
export const DashboardWidgetKeySchema = z.enum(DASHBOARD_WIDGET_KEYS);
export type DashboardWidgetKey = z.infer<typeof DashboardWidgetKeySchema>;

/** DSH-01: `widgets` is an optional comma-separated list of known keys. */
export const DashboardQuerySchema = z.object({
  widgets: z.preprocess(
    (v) => {
      if (v === undefined || v === '') return undefined;
      if (Array.isArray(v)) return v.flatMap((x) => String(x).split(',')).filter(Boolean);
      return String(v)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    },
    z.array(DashboardWidgetKeySchema).max(DASHBOARD_WIDGET_KEYS.length).optional(),
  ),
});
export type DashboardQuery = z.infer<typeof DashboardQuerySchema>;

export const DashboardWidgetResultSchema = z.object({
  status: z.enum(['ok', 'error']),
  metric: z.string().nullable().optional(),
  data: z.unknown().optional(),
});

export const DashboardResponseSchema = z.object({
  generatedAt: z.string(),
  today: z.string(),
  widgets: z.record(z.string(), DashboardWidgetResultSchema),
});
export type DashboardResponse = z.infer<typeof DashboardResponseSchema>;
