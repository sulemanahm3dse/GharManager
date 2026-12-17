import { z } from 'zod';
import {
  IdSchema,
  NonNegativeMoneyInputSchema,
  UpdatedAtSchema,
  YearMonthSchema,
} from './common';

/** BUD-01, BUD-03, BUD-04, BUD-05 path param (`:month` = YYYY-MM). */
export const BudgetMonthParamSchema = z.object({
  month: YearMonthSchema,
});
export type BudgetMonthParam = z.infer<typeof BudgetMonthParamSchema>;

export const BudgetCategoryInputSchema = z.object({
  categoryId: IdSchema,
  limitAmount: NonNegativeMoneyInputSchema,
  rolloverEnabled: z.boolean().optional(),
});

/** BUD-03: create or replace plan. `updatedAt` required only when replacing. */
export const UpsertBudgetSchema = z
  .object({
    totalAmount: NonNegativeMoneyInputSchema,
    categories: z.array(BudgetCategoryInputSchema).max(40),
    updatedAt: UpdatedAtSchema.optional(),
  })
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    v.categories.forEach((c, i) => {
      if (seen.has(c.categoryId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['categories', i, 'categoryId'],
          message: 'Duplicate category',
        });
      }
      seen.add(c.categoryId);
    });
  });
export type UpsertBudgetInput = z.infer<typeof UpsertBudgetSchema>;

/** BUD-02 */
export const BudgetListQuerySchema = z
  .object({
    from: YearMonthSchema.optional(),
    to: YearMonthSchema.optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: 'to must be on or after from', path: ['to'] });

/** BUD-06 */
export const BudgetSuggestionsQuerySchema = z.object({
  month: YearMonthSchema.optional(),
});

export const DEFAULT_BUDGET_HISTORY_MONTHS = 12;
export const MAX_BUDGET_HISTORY_MONTHS = 36;

/** BUD-07 */
export const BudgetHistoryQuerySchema = z.object({
  months: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_BUDGET_HISTORY_MONTHS)
    .default(DEFAULT_BUDGET_HISTORY_MONTHS),
});
export type BudgetHistoryQuery = z.infer<typeof BudgetHistoryQuerySchema>;
