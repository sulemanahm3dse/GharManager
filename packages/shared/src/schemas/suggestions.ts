import { z } from 'zod';

export const SUGGESTION_TYPES = ['BUDGET_PACING', 'RECURRING_CANDIDATE'] as const;
export const SuggestionTypeSchema = z.enum(SUGGESTION_TYPES);
export type SuggestionType = z.infer<typeof SuggestionTypeSchema>;

/** Lookback for detecting repeated manual expenses as recurring candidates. */
export const RECURRING_CANDIDATE_LOOKBACK_DAYS = 90;
/** Minimum distinct MANUAL expenses with same category+amount. */
export const RECURRING_CANDIDATE_MIN_COUNT = 3;
/** Minimum span between first and last occurrence (avoids same-week duplicates). */
export const RECURRING_CANDIDATE_MIN_SPAN_DAYS = 40;

/** Utilization may run this far ahead of elapsed month fraction before pacing fires. */
export const BUDGET_PACING_SLACK = 0.15;
