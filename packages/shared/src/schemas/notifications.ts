import { z } from 'zod';
import { BooleanQuerySchema, IdSchema, NO_CHANGES_MESSAGE, hasChanges } from './common';

/** NOT-01 */
export const NotificationListQuerySchema = z.object({
  unread: BooleanQuerySchema.optional(),
  householdId: IdSchema.optional(),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type NotificationListQuery = z.infer<typeof NotificationListQuerySchema>;

/** NOT-02 / NOT-03 (read-all) */
export const NotificationHouseholdQuerySchema = z.object({
  householdId: IdSchema.optional(),
});
export type NotificationHouseholdQuery = z.infer<typeof NotificationHouseholdQuerySchema>;

const TimeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Invalid time (expected HH:MM)');

/** `NotificationPreference` resource (USR-07). */
export const NotificationPreferenceSchema = z.object({
  householdId: IdSchema,
  pushEnabled: z.boolean(),
  emailEnabled: z.boolean(),
  billLeadDays: z.number().int().min(1).max(14),
  quietStart: TimeOfDaySchema.nullable().optional(),
  quietEnd: TimeOfDaySchema.nullable().optional(),
});
export type NotificationPreference = z.infer<typeof NotificationPreferenceSchema>;

/** USR-07: partial update. */
export const UpdateNotificationPreferenceSchema = z
  .object({
    pushEnabled: z.boolean().optional(),
    emailEnabled: z.boolean().optional(),
    billLeadDays: z.number().int().min(1).max(14).optional(),
    quietStart: TimeOfDaySchema.nullable().optional(),
    quietEnd: TimeOfDaySchema.nullable().optional(),
  })
  .refine((v) => hasChanges(v), { message: NO_CHANGES_MESSAGE });
export type UpdateNotificationPreferenceInput = z.infer<typeof UpdateNotificationPreferenceSchema>;

/** PSH-02 */
export const PushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .url()
    .max(2048)
    .refine((v) => v.startsWith('https://'), { message: 'endpoint must be an https URL' }),
  keys: z.object({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(256),
  }),
  userAgent: z.string().trim().max(300).optional(),
});
export type PushSubscriptionInput = z.infer<typeof PushSubscriptionSchema>;
