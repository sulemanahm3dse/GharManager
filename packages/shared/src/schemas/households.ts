import { z } from 'zod';

export const CreateHouseholdSchema = z.object({
  name: z.string().trim().min(2).max(60),
});

export const UpdateHouseholdSchema = z
  .object({
    name: z.string().trim().min(2).max(60).optional(),
    autoCopyBudget: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'No changes' });

export const TransferOwnershipSchema = z.object({
  targetMemberId: z.string().uuid(),
  password: z.string().min(1).max(128),
});

export const UpdateMemberSchema = z
  .object({
    role: z.enum(['ADMIN', 'MEMBER']).optional(),
    displayName: z.string().trim().min(1).max(60).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'No changes' });

export const CreateInvitationSchema = z.object({
  role: z.enum(['ADMIN', 'MEMBER']),
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((v) => v.toLowerCase())
    .optional(),
  maxUses: z.number().int().min(1).max(10).optional(),
});

export const AcceptInvitationSchema = z.object({
  token: z.string().min(1),
});

export const MemberSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  role: z.enum(['OWNER', 'ADMIN', 'MEMBER']),
  status: z.enum(['ACTIVE', 'LEFT', 'REMOVED']),
  displayName: z.string().nullable(),
  fullName: z.string().optional(),
  email: z.string().email().optional(),
  joinedAt: z.string(),
});
export type Member = z.infer<typeof MemberSchema>;

export const InvitationSchema = z.object({
  id: z.string().uuid(),
  role: z.enum(['ADMIN', 'MEMBER']),
  email: z.string().email().nullable().optional(),
  status: z.enum(['PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED']),
  maxUses: z.number(),
  useCount: z.number(),
  expiresAt: z.string(),
  link: z.string().optional(),
});
