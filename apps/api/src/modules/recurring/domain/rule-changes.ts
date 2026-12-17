import { type RecurringFrequency } from '@gharmanager/shared';

type JsonScalar = string | number | boolean | null;

/** Editable fields of a rule in API form (money as string, dates as YYYY-MM-DD). */
export type RuleFields = {
  name: string;
  categoryId: string;
  paymentMethodId: string | null;
  paidByMemberId: string | null;
  amount: string;
  autoConfirm: boolean;
  frequency: RecurringFrequency;
  intervalCount: number;
  dayOfMonth: number | null;
  weekday: number | null;
  startDate: string;
  endDate: string | null;
};

export type RulePatch = Partial<RuleFields>;

/** Fields of `next` that are provided and differ from `current`; `null` is a value, `undefined` is "not sent". */
export function diffRule(current: RuleFields, next: RulePatch): RulePatch {
  const changes: Record<string, JsonScalar> = {};
  for (const [field, value] of Object.entries(next) as [keyof RuleFields, JsonScalar | undefined][]) {
    if (value !== undefined && value !== current[field]) changes[field] = value;
  }
  return changes as RulePatch;
}

export function pickFields(
  source: Partial<RuleFields>,
  fields: readonly string[],
): Record<string, JsonScalar> {
  const out: Record<string, JsonScalar> = {};
  for (const f of fields) out[f] = source[f as keyof RuleFields] ?? null;
  return out;
}
