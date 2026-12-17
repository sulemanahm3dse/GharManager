import { z } from 'zod';
import { compareMoney, isMoneyString, normalizeMoney } from '../money/index';
import { isDateOnly, isYearMonth } from '../date/index';

/** Maximum single-expense amount (BR-MNY). */
export const MAX_EXPENSE_AMOUNT = '99999999.99';

const NUMERIC_RE = /^-?\d+(\.\d+)?$/;

function moneyIssue(v: string, allowZero: boolean): string | null {
  if (!NUMERIC_RE.test(v)) return 'AMOUNT_INVALID';
  if (!isMoneyString(v)) return 'AMOUNT_PRECISION';
  const cmp = compareMoney(v, '0');
  if (cmp < 0 || (cmp === 0 && !allowZero)) return 'AMOUNT_INVALID';
  if (compareMoney(v, MAX_EXPENSE_AMOUNT) > 0) return 'AMOUNT_TOO_LARGE';
  return null;
}

/** Positive decimal string with up to 2 decimals, normalized to 2 decimals. Issue messages are error codes. */
export const MoneyInputSchema = z
  .string()
  .trim()
  .superRefine((v, ctx) => {
    const issue = moneyIssue(v, false);
    if (issue) ctx.addIssue({ code: z.ZodIssueCode.custom, message: issue });
  })
  .transform((v) => normalizeMoney(v));

/** Non-negative decimal string (budgets), up to 2 decimals. Issue messages are error codes. */
export const NonNegativeMoneyInputSchema = z
  .string()
  .trim()
  .superRefine((v, ctx) => {
    const issue = moneyIssue(v, true);
    if (issue) ctx.addIssue({ code: z.ZodIssueCode.custom, message: issue });
  })
  .transform((v) => normalizeMoney(v));

/** YYYY-MM-DD calendar date (Asia/Karachi business date). */
export const DateOnlySchema = z.string().refine((v) => isDateOnly(v), {
  message: 'Invalid date (expected YYYY-MM-DD)',
});

/** YYYY-MM month key. */
export const YearMonthSchema = z.string().refine((v) => isYearMonth(v), {
  message: 'Invalid month (expected YYYY-MM)',
});

/** ISO timestamp used for optimistic concurrency (`updatedAt`). */
export const UpdatedAtSchema = z.string().datetime({ offset: true });

export const IdSchema = z.string().uuid();

export const NO_CHANGES_MESSAGE = 'No changes';

/** Reject empty partial update bodies, ignoring concurrency tokens. */
export function hasChanges(value: Record<string, unknown>, ignore: string[] = []): boolean {
  return Object.keys(value).some((k) => !ignore.includes(k) && value[k] !== undefined);
}

/** Query-string helper: accept repeated or comma-separated UUIDs as an array. */
export const UuidListQuerySchema = z.preprocess((v) => {
  if (v === undefined || v === '') return undefined;
  if (Array.isArray(v)) return v.flatMap((x) => String(x).split(',')).filter(Boolean);
  return String(v).split(',').filter(Boolean);
}, z.array(IdSchema).max(40).optional());

/** Query-string helper: "true"/"false" to boolean. */
export const BooleanQuerySchema = z.preprocess((v) => {
  if (v === 'true' || v === '1') return true;
  if (v === 'false' || v === '0') return false;
  return v;
}, z.boolean());
