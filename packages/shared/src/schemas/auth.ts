import { z } from 'zod';

export const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128, 'Password must be at most 128 characters');

export const RegisterBodySchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
  password: passwordSchema,
  acceptTerms: z.literal(true),
});
export type RegisterBody = z.infer<typeof RegisterBodySchema>;

export const LoginBodySchema = z.object({
  email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(128),
});
export type LoginBody = z.infer<typeof LoginBodySchema>;

export const PasswordResetRequestSchema = z.object({
  email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
});

export const PasswordResetConfirmSchema = z.object({
  token: z.string().min(1),
  newPassword: passwordSchema,
});

export const VerifyEmailConfirmSchema = z.object({
  token: z.string().min(1),
});

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});

export const UpdateProfileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100).optional(),
    phone: z
      .string()
      .regex(/^\+[1-9]\d{7,14}$/, 'Phone must be E.164')
      .nullable()
      .optional(),
    locale: z.literal('en').optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'No changes' });

export const UserPublicSchema = z.object({
  id: z.string().uuid(),
  fullName: z.string(),
  email: z.string().email(),
  emailVerified: z.boolean(),
  locale: z.string(),
  phone: z.string().nullable().optional(),
  status: z.enum(['ACTIVE', 'PENDING_DELETION', 'DELETED']),
});
export type UserPublic = z.infer<typeof UserPublicSchema>;

export const HouseholdSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  role: z.enum(['OWNER', 'ADMIN', 'MEMBER']),
  currency: z.literal('PKR'),
  timezone: z.string(),
  deletedAt: z.string().datetime().nullable().optional(),
});
export type HouseholdSummary = z.infer<typeof HouseholdSummarySchema>;
