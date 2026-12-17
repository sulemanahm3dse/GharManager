import { z } from 'zod';
import { isDateOnly } from '../date/index';
import {
  DateOnlySchema,
  IdSchema,
  MoneyInputSchema,
  NO_CHANGES_MESSAGE,
  UpdatedAtSchema,
  hasChanges,
} from './common';

export const RECURRING_FREQUENCIES = ['WEEKLY', 'MONTHLY', 'YEARLY'] as const;
export const RecurringFrequencySchema = z.enum(RECURRING_FREQUENCIES);
export type RecurringFrequency = z.infer<typeof RecurringFrequencySchema>;

export const RECURRING_RULE_STATUSES = ['ACTIVE', 'PAUSED', 'ENDED'] as const;
export const RecurringRuleStatusSchema = z.enum(RECURRING_RULE_STATUSES);

export const OCCURRENCE_STATUSES = ['PLANNED', 'CONFIRMED', 'SKIPPED'] as const;
export const OccurrenceStatusSchema = z.enum(OCCURRENCE_STATUSES);
export type OccurrenceStatus = z.infer<typeof OccurrenceStatusSchema>;

const RuleNameSchema = z.string().trim().min(1).max(60);

const RuleShape = {
  name: RuleNameSchema,
  categoryId: IdSchema,
  amount: MoneyInputSchema,
  frequency: RecurringFrequencySchema,
  intervalCount: z.number().int().min(1).max(12),
  dayOfMonth: z.number().int().min(1).max(31),
  weekday: z.number().int().min(0).max(6),
  startDate: DateOnlySchema,
  endDate: DateOnlySchema,
  autoConfirm: z.boolean(),
  paymentMethodId: IdSchema,
  paidByMemberId: IdSchema,
};

/** REC-02 */
export const CreateRecurringExpenseSchema = z
  .object({
    name: RuleShape.name,
    categoryId: RuleShape.categoryId,
    amount: RuleShape.amount,
    frequency: RuleShape.frequency,
    intervalCount: RuleShape.intervalCount.optional(),
    dayOfMonth: RuleShape.dayOfMonth.optional(),
    weekday: RuleShape.weekday.optional(),
    startDate: RuleShape.startDate,
    endDate: RuleShape.endDate.optional(),
    autoConfirm: RuleShape.autoConfirm.optional(),
    paymentMethodId: RuleShape.paymentMethodId.optional(),
    paidByMemberId: RuleShape.paidByMemberId.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.frequency === 'WEEKLY' && v.dayOfMonth !== undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['dayOfMonth'], message: 'INVALID_RECURRENCE' });
    }
    if (v.frequency !== 'WEEKLY' && v.weekday !== undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['weekday'], message: 'INVALID_RECURRENCE' });
    }
    if (v.frequency === 'YEARLY' && v.dayOfMonth !== undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['dayOfMonth'], message: 'INVALID_RECURRENCE' });
    }
    if (
      v.endDate &&
      isDateOnly(v.startDate) &&
      isDateOnly(v.endDate) &&
      v.endDate < v.startDate
    ) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endDate'], message: 'INVALID_RECURRENCE' });
    }
  });
export type CreateRecurringExpenseInput = z.infer<typeof CreateRecurringExpenseSchema>;

/** REC-03: partial plus required `updatedAt`. Cross-field checks happen server-side against the stored rule. */
export const UpdateRecurringExpenseSchema = z
  .object({
    name: RuleShape.name.optional(),
    categoryId: RuleShape.categoryId.optional(),
    amount: RuleShape.amount.optional(),
    frequency: RuleShape.frequency.optional(),
    intervalCount: RuleShape.intervalCount.optional(),
    dayOfMonth: RuleShape.dayOfMonth.nullable().optional(),
    weekday: RuleShape.weekday.nullable().optional(),
    startDate: RuleShape.startDate.optional(),
    endDate: RuleShape.endDate.nullable().optional(),
    autoConfirm: RuleShape.autoConfirm.optional(),
    paymentMethodId: RuleShape.paymentMethodId.nullable().optional(),
    paidByMemberId: RuleShape.paidByMemberId.nullable().optional(),
    updatedAt: UpdatedAtSchema,
  })
  .refine((v) => hasChanges(v, ['updatedAt']), { message: NO_CHANGES_MESSAGE });
export type UpdateRecurringExpenseInput = z.infer<typeof UpdateRecurringExpenseSchema>;

/** REC-01 */
export const RecurringListQuerySchema = z.object({
  status: RecurringRuleStatusSchema.optional(),
});

/** REC-05 */
export const OccurrenceListQuerySchema = z
  .object({
    status: OccurrenceStatusSchema.optional(),
    from: DateOnlySchema.optional(),
    to: DateOnlySchema.optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: 'to must be on or after from', path: ['to'] });

/** REC-06 */
export const ConfirmOccurrenceSchema = z.object({
  amount: MoneyInputSchema.optional(),
  expenseDate: DateOnlySchema.optional(),
  paymentMethodId: IdSchema.optional(),
  paidByMemberId: IdSchema.optional(),
});
export type ConfirmOccurrenceInput = z.infer<typeof ConfirmOccurrenceSchema>;

/** REC-08 */
export const UnconfirmOccurrenceSchema = z.object({
  reason: z.string().trim().min(3).max(300),
});
export type UnconfirmOccurrenceInput = z.infer<typeof UnconfirmOccurrenceSchema>;
