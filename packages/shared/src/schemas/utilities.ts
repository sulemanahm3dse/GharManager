import { z } from 'zod';
import { compareMoney } from '../money/index';
import { isDateOnly } from '../date/index';
import {
  BooleanQuerySchema,
  DateOnlySchema,
  IdSchema,
  MoneyInputSchema,
  NO_CHANGES_MESSAGE,
  NonNegativeMoneyInputSchema,
  UpdatedAtSchema,
  hasChanges,
} from './common';

export const UTILITY_TYPES = ['ELECTRICITY', 'GAS', 'WATER', 'INTERNET', 'MOBILE', 'OTHER'] as const;
export const UtilityTypeSchema = z.enum(UTILITY_TYPES);
export type UtilityType = z.infer<typeof UtilityTypeSchema>;

export const BILL_STATUSES = ['OPEN', 'PARTIALLY_PAID', 'PAID', 'VOID'] as const;
export const BillStatusSchema = z.enum(BILL_STATUSES);
export type BillStatus = z.infer<typeof BillStatusSchema>;

export const MAX_BILL_LINE_ITEMS = 30;

/** Non-negative decimal with up to 3 decimals (units consumed, meter readings). */
const ThreeDecimalSchema = z
  .string()
  .trim()
  .regex(/^\d{1,11}(\.\d{1,3})?$/, 'Invalid number (non-negative, up to 3 decimals)');

const NotesSchema = z.string().trim().max(2000);
const ReasonSchema = z.string().trim().min(3).max(300);

function validateDateRange(v: { from?: string; to?: string }, ctx: z.RefinementCtx) {
  if (v.from && v.to && isDateOnly(v.from) && isDateOnly(v.to) && v.from > v.to) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: 'to must be on or after from' });
  }
}

const PageShape = {
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

// --- Providers (UTL-01, UTL-02) ---

export const UtilityProviderListQuerySchema = z.object({
  utilityType: UtilityTypeSchema.optional(),
});
export type UtilityProviderListQuery = z.infer<typeof UtilityProviderListQuerySchema>;

export const CreateUtilityProviderSchema = z.object({
  name: z.string().trim().min(1).max(60),
  utilityType: UtilityTypeSchema,
});
export type CreateUtilityProviderInput = z.infer<typeof CreateUtilityProviderSchema>;

// --- Accounts (UTL-03 to UTL-08) ---

export const CreateUtilityAccountSchema = z
  .object({
    utilityType: UtilityTypeSchema,
    providerId: IdSchema.optional(),
    customProviderName: z.string().trim().min(1).max(60).optional(),
    nickname: z.string().trim().min(1).max(60),
    accountNumber: z.string().trim().min(1).max(40).optional(),
    meterNumber: z.string().trim().min(1).max(40).optional(),
    unit: z.string().trim().min(1).max(20).optional(),
    expenseCategoryId: IdSchema.optional(),
    notes: NotesSchema.optional(),
  })
  .refine((v) => Boolean(v.providerId) || Boolean(v.customProviderName), {
    path: ['providerId'],
    message: 'providerId or customProviderName is required',
  });
export type CreateUtilityAccountInput = z.infer<typeof CreateUtilityAccountSchema>;

/** `utilityType` is accepted so the server can reject changes with TYPE_LOCKED. */
export const UpdateUtilityAccountSchema = z
  .object({
    utilityType: UtilityTypeSchema.optional(),
    providerId: IdSchema.nullable().optional(),
    customProviderName: z.string().trim().min(1).max(60).nullable().optional(),
    nickname: z.string().trim().min(1).max(60).optional(),
    accountNumber: z.string().trim().min(1).max(40).nullable().optional(),
    meterNumber: z.string().trim().min(1).max(40).nullable().optional(),
    unit: z.string().trim().min(1).max(20).nullable().optional(),
    expenseCategoryId: IdSchema.optional(),
    notes: NotesSchema.nullable().optional(),
  })
  .refine((v) => hasChanges(v), { message: NO_CHANGES_MESSAGE });
export type UpdateUtilityAccountInput = z.infer<typeof UpdateUtilityAccountSchema>;

export const UtilityAccountListQuerySchema = z.object({
  utilityType: UtilityTypeSchema.optional(),
  includeArchived: BooleanQuerySchema.default(false),
});
export type UtilityAccountListQuery = z.infer<typeof UtilityAccountListQuerySchema>;

export const UtilityAccountAnalysisQuerySchema = z.object({
  months: z.coerce.number().int().min(3).max(36).default(12),
});
export type UtilityAccountAnalysisQuery = z.infer<typeof UtilityAccountAnalysisQuerySchema>;

// --- Meter readings (MTR-01 to MTR-03) ---

export const CreateMeterReadingSchema = z.object({
  utilityAccountId: IdSchema,
  readingDate: DateOnlySchema,
  readingValue: ThreeDecimalSchema,
  isReset: z.boolean().optional(),
  notes: NotesSchema.optional(),
});
export type CreateMeterReadingInput = z.infer<typeof CreateMeterReadingSchema>;

export const UpdateMeterReadingSchema = z
  .object({
    readingDate: DateOnlySchema.optional(),
    readingValue: ThreeDecimalSchema.optional(),
    isReset: z.boolean().optional(),
    notes: NotesSchema.nullable().optional(),
  })
  .refine((v) => hasChanges(v), { message: NO_CHANGES_MESSAGE });
export type UpdateMeterReadingInput = z.infer<typeof UpdateMeterReadingSchema>;

export const MeterReadingListQuerySchema = z
  .object({
    accountId: IdSchema,
    from: DateOnlySchema.optional(),
    to: DateOnlySchema.optional(),
  })
  .superRefine(validateDateRange);
export type MeterReadingListQuery = z.infer<typeof MeterReadingListQuerySchema>;

// --- Bills (BILL-01 to BILL-06) ---

export const BillLineItemSchema = z.object({
  label: z.string().trim().min(1).max(60),
  amount: NonNegativeMoneyInputSchema,
});
export type BillLineItem = z.infer<typeof BillLineItemSchema>;

const LineItemsSchema = z.array(BillLineItemSchema).max(MAX_BILL_LINE_ITEMS);

export const BillMeterReadingSchema = z.object({
  readingDate: DateOnlySchema,
  readingValue: ThreeDecimalSchema,
  isReset: z.boolean().default(false),
});
export type BillMeterReadingInput = z.infer<typeof BillMeterReadingSchema>;

function validateBillShape(
  v: {
    billingPeriodStart?: string;
    billingPeriodEnd?: string;
    amountDue?: string;
    amountDueLate?: string | null;
  },
  ctx: z.RefinementCtx,
) {
  if (
    v.billingPeriodStart &&
    v.billingPeriodEnd &&
    isDateOnly(v.billingPeriodStart) &&
    isDateOnly(v.billingPeriodEnd) &&
    v.billingPeriodStart > v.billingPeriodEnd
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['billingPeriodEnd'],
      message: 'billingPeriodEnd must be on or after billingPeriodStart',
    });
  }
  if (v.amountDue && v.amountDueLate && compareMoney(v.amountDueLate, v.amountDue) < 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['amountDueLate'],
      message: 'amountDueLate must be at least amountDue',
    });
  }
}

/** BILL-02 */
export const CreateUtilityBillSchema = z
  .object({
    utilityAccountId: IdSchema,
    billingPeriodStart: DateOnlySchema,
    billingPeriodEnd: DateOnlySchema,
    issueDate: DateOnlySchema.optional(),
    dueDate: DateOnlySchema,
    amountDue: NonNegativeMoneyInputSchema,
    amountDueLate: NonNegativeMoneyInputSchema.optional(),
    unitsConsumed: ThreeDecimalSchema.optional(),
    billReference: z.string().trim().min(1).max(60).optional(),
    lineItems: LineItemsSchema.optional(),
    meterReading: BillMeterReadingSchema.optional(),
    confirmPossibleDuplicate: z.boolean().optional(),
  })
  .superRefine(validateBillShape);
export type CreateUtilityBillInput = z.infer<typeof CreateUtilityBillSchema>;

/** BILL-04: partial edit plus required `updatedAt` (optimistic concurrency). */
export const UpdateUtilityBillSchema = z
  .object({
    billingPeriodStart: DateOnlySchema.optional(),
    billingPeriodEnd: DateOnlySchema.optional(),
    issueDate: DateOnlySchema.nullable().optional(),
    dueDate: DateOnlySchema.optional(),
    amountDue: NonNegativeMoneyInputSchema.optional(),
    amountDueLate: NonNegativeMoneyInputSchema.nullable().optional(),
    unitsConsumed: ThreeDecimalSchema.nullable().optional(),
    billReference: z.string().trim().min(1).max(60).nullable().optional(),
    lineItems: LineItemsSchema.optional(),
    confirmPossibleDuplicate: z.boolean().optional(),
    updatedAt: UpdatedAtSchema,
  })
  .superRefine(validateBillShape)
  .refine((v) => hasChanges(v, ['updatedAt', 'confirmPossibleDuplicate']), {
    message: NO_CHANGES_MESSAGE,
  });
export type UpdateUtilityBillInput = z.infer<typeof UpdateUtilityBillSchema>;

/** BILL-05 */
export const VoidBillSchema = z.object({ reason: ReasonSchema });
export type VoidBillInput = z.infer<typeof VoidBillSchema>;

export const BillListQuerySchema = z
  .object({
    accountId: IdSchema.optional(),
    status: BillStatusSchema.optional(),
    overdue: BooleanQuerySchema.optional(),
    unusuallyHigh: BooleanQuerySchema.optional(),
    from: DateOnlySchema.optional(),
    to: DateOnlySchema.optional(),
    ...PageShape,
  })
  .superRefine(validateDateRange);
export type BillListQuery = z.infer<typeof BillListQuerySchema>;

// --- Payments (PAY-01 to PAY-03) ---

/** PAY-01 (requires an Idempotency-Key header). */
export const CreateUtilityPaymentSchema = z.object({
  amount: MoneyInputSchema,
  paymentDate: DateOnlySchema,
  paymentMethodId: IdSchema.optional(),
  paidByMemberId: IdSchema.optional(),
  reference: z.string().trim().min(1).max(60).optional(),
});
export type CreateUtilityPaymentInput = z.infer<typeof CreateUtilityPaymentSchema>;

/** PAY-03 */
export const VoidPaymentSchema = z.object({ reason: ReasonSchema });
export type VoidPaymentInput = z.infer<typeof VoidPaymentSchema>;

export const PaymentListQuerySchema = z
  .object({
    billId: IdSchema.optional(),
    accountId: IdSchema.optional(),
    from: DateOnlySchema.optional(),
    to: DateOnlySchema.optional(),
    status: z.enum(['ACTIVE', 'VOID', 'ALL']).default('ACTIVE'),
    ...PageShape,
  })
  .superRefine(validateDateRange);
export type PaymentListQuery = z.infer<typeof PaymentListQuerySchema>;

// --- Seed data (docs/12 section 12) ---

export type DefaultUtilityProvider = { name: string; utilityType: UtilityType };

const providers = (utilityType: UtilityType, names: string[]): DefaultUtilityProvider[] =>
  names.map((name) => ({ name, utilityType }));

/** Global provider seed (household_id IS NULL), plus one "Other" per type. */
export const DEFAULT_UTILITY_PROVIDERS: readonly DefaultUtilityProvider[] = [
  ...providers('ELECTRICITY', [
    'K-Electric',
    'LESCO',
    'IESCO',
    'FESCO',
    'GEPCO',
    'MEPCO',
    'PESCO',
    'HESCO',
    'QESCO',
    'SEPCO',
    'TESCO',
  ]),
  ...providers('GAS', ['SSGC', 'SNGPL']),
  ...providers('WATER', ['KWSC', 'WASA Lahore', 'WASA Rawalpindi']),
  ...providers('INTERNET', ['PTCL', 'StormFiber', 'Nayatel', 'Wateen']),
  ...providers('MOBILE', ['Jazz', 'Zong', 'Telenor', 'Ufone']),
  ...UTILITY_TYPES.map((utilityType) => ({ name: 'Other', utilityType })),
];
