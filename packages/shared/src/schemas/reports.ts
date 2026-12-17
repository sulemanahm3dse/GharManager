import { z } from 'zod';
import { isDateOnly } from '../date/index';
import { DateOnlySchema, YearMonthSchema } from './common';

/** RPT-01 */
export const MonthlyReportQuerySchema = z.object({
  month: YearMonthSchema,
});
export type MonthlyReportQuery = z.infer<typeof MonthlyReportQuerySchema>;

/** RPT-04 */
export const UtilitiesReportQuerySchema = z
  .object({
    from: DateOnlySchema,
    to: DateOnlySchema,
  })
  .superRefine((v, ctx) => {
    if (isDateOnly(v.from) && isDateOnly(v.to) && v.from > v.to) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: 'to must be on or after from' });
    }
  });
export type UtilitiesReportQuery = z.infer<typeof UtilitiesReportQuerySchema>;

/** RPT-05 */
export const BudgetPerformanceQuerySchema = z.object({
  month: YearMonthSchema,
});
export type BudgetPerformanceQuery = z.infer<typeof BudgetPerformanceQuerySchema>;

/** Doc 07 workflow 38: forecast target month is current through this many months ahead. */
export const MAX_FORECAST_MONTHS_AHEAD = 3;

/** RPT-07 — `month` optional; API defaults to next calendar month. */
export const ForecastQuerySchema = z.object({
  month: YearMonthSchema.optional(),
});
export type ForecastQuery = z.infer<typeof ForecastQuerySchema>;

/** Calendar year for RPT-02 (range checked against today in the API). */
export const ReportYearSchema = z
  .string()
  .regex(/^\d{4}$/, 'Invalid year')
  .transform((v) => Number(v))
  .refine((y) => y >= 2000 && y <= 2100, { message: 'YEAR_OUT_OF_RANGE' });

/** RPT-02 */
export const YearlyReportQuerySchema = z.object({
  year: ReportYearSchema,
});
export type YearlyReportQuery = z.infer<typeof YearlyReportQuerySchema>;

export const TRENDS_GROUP_BY = ['category', 'total'] as const;
export const DEFAULT_TRENDS_MONTHS = 12;
export const MAX_TRENDS_MONTHS = 36;

/** RPT-03 */
export const TrendsQuerySchema = z.object({
  months: z.coerce.number().int().min(3).max(MAX_TRENDS_MONTHS).default(DEFAULT_TRENDS_MONTHS),
  groupBy: z.enum(TRENDS_GROUP_BY).default('category'),
});
export type TrendsQuery = z.infer<typeof TrendsQuerySchema>;

/** Doc 11: rising category thresholds. */
export const RISING_CATEGORY_MIN_PCT = 10;
export const RISING_CATEGORY_MIN_MONTHLY = '1000.00';
