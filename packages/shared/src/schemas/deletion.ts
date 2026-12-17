import { z } from 'zod';

/** HH-05: owner schedules household deletion (30-day restore window). */
export const DeleteHouseholdSchema = z.object({
  confirmName: z.string().trim().min(1).max(60),
  password: z.string().min(1).max(128),
});
export type DeleteHouseholdInput = z.infer<typeof DeleteHouseholdSchema>;

/** USR-08: request account deletion (7-day cooling-off). */
export const DeleteAccountSchema = z.object({
  password: z.string().min(1).max(128),
  confirmation: z.literal('DELETE'),
  deleteSoleHouseholds: z.boolean().default(false),
});
export type DeleteAccountInput = z.infer<typeof DeleteAccountSchema>;
