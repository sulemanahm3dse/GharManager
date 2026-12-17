import { z } from 'zod';
import { isDateOnly } from '../date/index';
import {
  BooleanQuerySchema,
  DateOnlySchema,
  IdSchema,
  NonNegativeMoneyInputSchema,
  NO_CHANGES_MESSAGE,
  UpdatedAtSchema,
  hasChanges,
} from './common';

export const MAINTENANCE_TASK_STATUSES = ['PENDING', 'DONE', 'CANCELLED'] as const;
export const MaintenanceTaskStatusSchema = z.enum(MAINTENANCE_TASK_STATUSES);
export type MaintenanceTaskStatus = z.infer<typeof MaintenanceTaskStatusSchema>;

export const RECURRENCE_UNITS = ['DAY', 'WEEK', 'MONTH', 'YEAR'] as const;
export const RecurrenceUnitSchema = z.enum(RECURRENCE_UNITS);
export type MaintenanceRecurrenceUnit = z.infer<typeof RecurrenceUnitSchema>;

export const RECURRENCE_BASES = ['FROM_COMPLETION', 'FIXED'] as const;
export const RecurrenceBasisSchema = z.enum(RECURRENCE_BASES);
export type MaintenanceRecurrenceBasis = z.infer<typeof RecurrenceBasisSchema>;

export const MAX_PENDING_MAINTENANCE_TASKS = 200;

export const MAINTENANCE_CATEGORY_SUGGESTIONS = [
  'AC servicing',
  'Water tank cleaning',
  'Water filter',
  'Refrigerator',
  'Plumbing',
  'Electrical',
  'Generator',
  'Pest control',
  'Other',
] as const;

const TitleSchema = z.string().trim().min(1).max(80);
const CategorySchema = z.string().trim().min(1).max(30);
const DescriptionSchema = z.string().trim().min(1).max(1000);

function everyMax(unit: MaintenanceRecurrenceUnit): number {
  switch (unit) {
    case 'DAY':
      return 60;
    case 'WEEK':
      return 52;
    case 'MONTH':
      return 24;
    case 'YEAR':
      return 5;
  }
}

export const MaintenanceRecurrenceSchema = z
  .object({
    unit: RecurrenceUnitSchema,
    every: z.number().int().min(1).max(60),
    basis: RecurrenceBasisSchema.optional().default('FROM_COMPLETION'),
  })
  .superRefine((v, ctx) => {
    if (v.every > everyMax(v.unit)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['every'],
        message: 'INVALID_RECURRENCE',
      });
    }
  });
export type MaintenanceRecurrenceInput = z.infer<typeof MaintenanceRecurrenceSchema>;

export const MaintenanceTaskListQuerySchema = z.object({
  status: MaintenanceTaskStatusSchema.optional(),
  overdue: BooleanQuerySchema.optional(),
  category: z.string().trim().min(1).max(30).optional(),
  from: DateOnlySchema.optional(),
  to: DateOnlySchema.optional(),
});
export type MaintenanceTaskListQuery = z.infer<typeof MaintenanceTaskListQuerySchema>;

export const CreateMaintenanceTaskSchema = z
  .object({
    title: TitleSchema,
    category: CategorySchema,
    description: DescriptionSchema.optional(),
    dueDate: DateOnlySchema,
    estimatedCost: NonNegativeMoneyInputSchema.optional(),
    recurrence: MaintenanceRecurrenceSchema.optional(),
  });
export type CreateMaintenanceTaskInput = z.infer<typeof CreateMaintenanceTaskSchema>;

export const UpdateMaintenanceTaskSchema = z
  .object({
    title: TitleSchema.optional(),
    category: CategorySchema.optional(),
    description: DescriptionSchema.nullable().optional(),
    dueDate: DateOnlySchema.optional(),
    estimatedCost: NonNegativeMoneyInputSchema.nullable().optional(),
    recurrence: MaintenanceRecurrenceSchema.nullable().optional(),
    updatedAt: UpdatedAtSchema,
  })
  .refine((v) => hasChanges(v, ['updatedAt']), { message: NO_CHANGES_MESSAGE });
export type UpdateMaintenanceTaskInput = z.infer<typeof UpdateMaintenanceTaskSchema>;

export const CompleteMaintenanceTaskSchema = z.object({
  completedOn: DateOnlySchema.optional(),
  actualCost: NonNegativeMoneyInputSchema.optional(),
  notes: z.string().trim().min(1).max(1000).optional(),
  paymentMethodId: IdSchema.optional(),
  paidByMemberId: IdSchema.optional(),
  categoryId: IdSchema.optional(),
  confirmDuplicate: z.boolean().optional(),
});
export type CompleteMaintenanceTaskInput = z.infer<typeof CompleteMaintenanceTaskSchema>;

export const VoidMaintenanceCompletionSchema = z.object({
  reason: z.string().trim().min(3).max(300),
});
export type VoidMaintenanceCompletionInput = z.infer<typeof VoidMaintenanceCompletionSchema>;

/** Validate recurrence pair completeness outside Zod when patching null clears. */
export function isValidRecurrencePair(
  unit: string | null | undefined,
  every: number | null | undefined,
): boolean {
  const hasUnit = unit != null;
  const hasEvery = every != null;
  return hasUnit === hasEvery;
}

export function isDateOnlyString(value: string): boolean {
  return isDateOnly(value);
}
