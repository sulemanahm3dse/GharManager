import { z } from 'zod';
import { compareMoney, isMoneyString } from '../money/index';
import { isDateOnly } from '../date/index';
import {
  DateOnlySchema,
  IdSchema,
  MoneyInputSchema,
  NO_CHANGES_MESSAGE,
  UpdatedAtSchema,
  UuidListQuerySchema,
  hasChanges,
} from './common';

export const EXPENSE_SOURCE_TYPES = [
  'MANUAL',
  'UTILITY_PAYMENT',
  'RECURRING',
  'GROCERY_TRIP',
  'MAINTENANCE',
] as const;
export const ExpenseSourceTypeSchema = z.enum(EXPENSE_SOURCE_TYPES);
export type ExpenseSourceType = z.infer<typeof ExpenseSourceTypeSchema>;

const DescriptionSchema = z.string().trim().max(500);
const NotesSchema = z.string().trim().max(2000);

/** EXP-02 */
export const CreateExpenseSchema = z.object({
  amount: MoneyInputSchema,
  categoryId: IdSchema,
  expenseDate: DateOnlySchema,
  paymentMethodId: IdSchema.optional(),
  paidByMemberId: IdSchema.optional(),
  description: DescriptionSchema.optional(),
  notes: NotesSchema.optional(),
  confirmDuplicate: z.boolean().optional(),
});
export type CreateExpenseInput = z.infer<typeof CreateExpenseSchema>;

/** EXP-04: partial edit plus required `updatedAt` (optimistic concurrency). */
export const UpdateExpenseSchema = z
  .object({
    amount: MoneyInputSchema.optional(),
    categoryId: IdSchema.optional(),
    expenseDate: DateOnlySchema.optional(),
    paymentMethodId: IdSchema.nullable().optional(),
    paidByMemberId: IdSchema.nullable().optional(),
    description: DescriptionSchema.nullable().optional(),
    notes: NotesSchema.nullable().optional(),
    updatedAt: UpdatedAtSchema,
  })
  .refine((v) => hasChanges(v, ['updatedAt']), { message: NO_CHANGES_MESSAGE });
export type UpdateExpenseInput = z.infer<typeof UpdateExpenseSchema>;

/** EXP-05 */
export const VoidExpenseSchema = z.object({
  reason: z.string().trim().min(3).max(300),
});

const ListFilterShape = {
  from: DateOnlySchema.optional(),
  to: DateOnlySchema.optional(),
  categoryId: UuidListQuerySchema,
  paymentMethodId: UuidListQuerySchema,
  paidByMemberId: IdSchema.optional(),
  createdByMemberId: IdSchema.optional(),
  sourceType: ExpenseSourceTypeSchema.optional(),
  minAmount: z
    .string()
    .trim()
    .refine((v) => isMoneyString(v) && compareMoney(v, '0') >= 0, 'Invalid amount')
    .optional(),
  maxAmount: z
    .string()
    .trim()
    .refine((v) => isMoneyString(v) && compareMoney(v, '0') >= 0, 'Invalid amount')
    .optional(),
  q: z.string().trim().max(100).optional(),
  status: z.enum(['ACTIVE', 'VOID', 'ALL']).default('ACTIVE'),
};

function validateRanges(
  v: { from?: string; to?: string; minAmount?: string; maxAmount?: string },
  ctx: z.RefinementCtx,
) {
  if (v.from && v.to && isDateOnly(v.from) && isDateOnly(v.to) && v.from > v.to) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: 'to must be on or after from' });
  }
  if (v.minAmount && v.maxAmount && compareMoney(v.minAmount, v.maxAmount) > 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['maxAmount'],
      message: 'maxAmount must be at least minAmount',
    });
  }
}

/** EXP-01 */
export const ExpenseListQuerySchema = z
  .object({
    ...ListFilterShape,
    sort: z.enum(['date_desc', 'date_asc', 'amount_desc']).default('date_desc'),
    cursor: z.string().max(500).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .superRefine(validateRanges);
export type ExpenseListQuery = z.infer<typeof ExpenseListQuerySchema>;

/** EXP-07 / EXP-08 (filters as EXP-01 plus `groupBy`). */
export const ExpenseSummaryQuerySchema = z
  .object({
    ...ListFilterShape,
    groupBy: z.enum(['category', 'member', 'paymentMethod', 'day', 'month']).default('category'),
  })
  .superRefine(validateRanges);
export type ExpenseSummaryQuery = z.infer<typeof ExpenseSummaryQuerySchema>;

/** EXP-08 CSV export uses the same filters as the list, without paging. */
export const ExpenseExportQuerySchema = z.object(ListFilterShape).superRefine(validateRanges);

export const ExpenseSchema = z.object({
  id: z.string().uuid(),
  amount: z.string(),
  categoryId: z.string().uuid(),
  expenseDate: z.string(),
  paymentMethodId: z.string().uuid().nullable(),
  paidByMemberId: z.string().uuid().nullable(),
  createdByMemberId: z.string().uuid(),
  description: z.string().nullable(),
  notes: z.string().nullable(),
  sourceType: ExpenseSourceTypeSchema,
  status: z.enum(['ACTIVE', 'VOID']),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Expense = z.infer<typeof ExpenseSchema>;
