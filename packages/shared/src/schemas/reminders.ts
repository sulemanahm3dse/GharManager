import { z } from 'zod';
import { isDateOnly } from '../date/index';
import {
  DateOnlySchema,
  IdSchema,
  NO_CHANGES_MESSAGE,
  hasChanges,
} from './common';
import { RecurrenceUnitSchema, type MaintenanceRecurrenceUnit } from './maintenance';

export const REMINDER_TYPES = [
  'UTILITY_BILL_DUE',
  'RECURRING_EXPENSE',
  'RENT',
  'STAFF_SALARY',
  'MAINTENANCE',
  'GROCERY',
  'CUSTOM',
] as const;
export const ReminderTypeSchema = z.enum(REMINDER_TYPES);
export type ReminderType = z.infer<typeof ReminderTypeSchema>;

export const REMINDER_AUDIENCES = ['HOUSEHOLD', 'MEMBER'] as const;
export const ReminderAudienceSchema = z.enum(REMINDER_AUDIENCES);
export type ReminderAudience = z.infer<typeof ReminderAudienceSchema>;

export const MAX_ACTIVE_CUSTOM_REMINDERS_PER_MEMBER = 50;
export const MAX_CALENDAR_RANGE_DAYS = 62;
export const CUSTOM_REMINDER_HORIZON_DAYS = 35;

export const CALENDAR_EVENT_TYPES = [
  'BILL_DUE',
  'RECURRING_PLANNED',
  'MAINTENANCE_DUE',
  'SHOPPING_PLANNED',
  'REMINDER',
] as const;
export const CalendarEventTypeSchema = z.enum(CALENDAR_EVENT_TYPES);
export type CalendarEventType = z.infer<typeof CalendarEventTypeSchema>;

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

export const ReminderRecurrenceSchema = z
  .object({
    unit: RecurrenceUnitSchema,
    every: z.number().int().min(1).max(60),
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
export type ReminderRecurrenceInput = z.infer<typeof ReminderRecurrenceSchema>;

export const ReminderListQuerySchema = z.object({
  from: DateOnlySchema.optional(),
  to: DateOnlySchema.optional(),
  type: ReminderTypeSchema.optional(),
});
export type ReminderListQuery = z.infer<typeof ReminderListQuerySchema>;

export const CreateReminderSchema = z.object({
  title: z.string().trim().min(1).max(100),
  body: z.string().trim().min(1).max(500).optional(),
  fireAt: z.string().datetime({ offset: true }),
  recurrence: ReminderRecurrenceSchema.optional(),
  audience: ReminderAudienceSchema.optional().default('HOUSEHOLD'),
  targetMemberId: IdSchema.optional(),
});
export type CreateReminderInput = z.infer<typeof CreateReminderSchema>;

export const UpdateReminderSchema = z
  .object({
    title: z.string().trim().min(1).max(100).optional(),
    body: z.string().trim().min(1).max(500).nullable().optional(),
    fireAt: z.string().datetime({ offset: true }).optional(),
    recurrence: ReminderRecurrenceSchema.nullable().optional(),
    audience: ReminderAudienceSchema.optional(),
    targetMemberId: IdSchema.nullable().optional(),
  })
  .refine((v) => hasChanges(v), { message: NO_CHANGES_MESSAGE });
export type UpdateReminderInput = z.infer<typeof UpdateReminderSchema>;

export const CalendarQuerySchema = z
  .object({
    from: DateOnlySchema,
    to: DateOnlySchema,
  })
  .superRefine((v, ctx) => {
    if (!isDateOnly(v.from) || !isDateOnly(v.to)) return;
    if (v.from > v.to) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: 'to must be on or after from',
      });
      return;
    }
    const ms =
      Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`);
    const days = Math.round(ms / (24 * 60 * 60 * 1000)) + 1;
    if (days > MAX_CALENDAR_RANGE_DAYS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: 'RANGE_TOO_LARGE',
      });
    }
  });
export type CalendarQuery = z.infer<typeof CalendarQuerySchema>;
