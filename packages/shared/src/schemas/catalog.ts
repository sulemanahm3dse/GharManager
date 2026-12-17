import { z } from 'zod';
import { BooleanQuerySchema, NO_CHANGES_MESSAGE, hasChanges } from './common';

export const PAYMENT_METHOD_TYPES = [
  'CASH',
  'BANK_TRANSFER',
  'DEBIT_CARD',
  'CREDIT_CARD',
  'WALLET',
  'OTHER',
] as const;
export const PaymentMethodTypeSchema = z.enum(PAYMENT_METHOD_TYPES);
export type PaymentMethodType = z.infer<typeof PaymentMethodTypeSchema>;

const NameSchema = z.string().trim().min(1).max(40);
const ColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Invalid color (expected #RRGGBB)');
const IconSchema = z.string().trim().min(1).max(40);

/** CAT-01 */
export const CategoryListQuerySchema = z.object({
  includeArchived: BooleanQuerySchema.optional(),
});

/** CAT-02 */
export const CreateCategorySchema = z.object({
  name: NameSchema,
  color: ColorSchema.optional(),
  icon: IconSchema.optional(),
});

/** CAT-03 */
export const UpdateCategorySchema = z
  .object({
    name: NameSchema.optional(),
    color: ColorSchema.nullable().optional(),
    icon: IconSchema.nullable().optional(),
    sortOrder: z.number().int().min(0).max(10000).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => hasChanges(v), { message: NO_CHANGES_MESSAGE });

/** PM-01 */
export const CreatePaymentMethodSchema = z.object({
  name: NameSchema,
  type: PaymentMethodTypeSchema,
});

/** PM-02 */
export const UpdatePaymentMethodSchema = z
  .object({
    name: NameSchema.optional(),
    type: PaymentMethodTypeSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => hasChanges(v), { message: NO_CHANGES_MESSAGE });

export const CategorySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  systemKey: z.string().nullable(),
  color: z.string().nullable(),
  icon: z.string().nullable(),
  sortOrder: z.number().int(),
  isActive: z.boolean(),
  archivedAt: z.string().nullable().optional(),
});
export type Category = z.infer<typeof CategorySchema>;

export const PaymentMethodSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  type: PaymentMethodTypeSchema,
  isActive: z.boolean(),
  archivedAt: z.string().nullable().optional(),
});
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

/** Seed data (docs/05-expense-management.md section 10). */
export const DEFAULT_EXPENSE_CATEGORIES = [
  { name: 'Electricity', systemKey: 'ELECTRICITY' },
  { name: 'Gas', systemKey: 'GAS' },
  { name: 'Water', systemKey: 'WATER' },
  { name: 'Internet', systemKey: 'INTERNET' },
  { name: 'Mobile', systemKey: 'MOBILE' },
  { name: 'Groceries', systemKey: 'GROCERIES' },
  { name: 'Rent', systemKey: 'RENT' },
  { name: 'Domestic staff salaries', systemKey: 'DOMESTIC_STAFF' },
  { name: 'Transport', systemKey: 'TRANSPORT' },
  { name: 'Education', systemKey: 'EDUCATION' },
  { name: 'Healthcare', systemKey: 'HEALTHCARE' },
  { name: 'Household supplies', systemKey: 'HOUSEHOLD_SUPPLIES' },
  { name: 'Repairs', systemKey: 'REPAIRS' },
  { name: 'Entertainment', systemKey: 'ENTERTAINMENT' },
  { name: 'Other', systemKey: 'OTHER' },
  { name: 'Water tanker', systemKey: 'WATER_TANKER' },
  { name: 'Generator/UPS fuel', systemKey: 'GENERATOR_FUEL' },
] as const;

export const DEFAULT_PAYMENT_METHODS = [
  { name: 'Cash', type: 'CASH' },
  { name: 'Bank transfer', type: 'BANK_TRANSFER' },
  { name: 'Debit card', type: 'DEBIT_CARD' },
  { name: 'Credit card', type: 'CREDIT_CARD' },
  { name: 'JazzCash', type: 'WALLET' },
  { name: 'Easypaisa', type: 'WALLET' },
  { name: 'Raast', type: 'BANK_TRANSFER' },
  { name: '1Bill', type: 'OTHER' },
  { name: 'Other', type: 'OTHER' },
] as const satisfies ReadonlyArray<{ name: string; type: PaymentMethodType }>;
