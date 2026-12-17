import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type OccurrenceStatus, type RecurringFrequency } from '@gharmanager/shared';
import { apiClient } from '@/lib/api/client';
import { invalidateSpending } from '@/lib/query/invalidation';
import { queryKeys } from '@/lib/query/keys';

type CatalogRef = { id: string; name: string; archived: boolean };

export type RecurringRuleDto = {
  id: string;
  name: string;
  categoryId: string;
  category: CatalogRef;
  amount: string;
  frequency: RecurringFrequency;
  intervalCount: number;
  dayOfMonth: number | null;
  weekday: number | null;
  startDate: string;
  endDate: string | null;
  autoConfirm: boolean;
  paymentMethodId: string | null;
  paymentMethod: CatalogRef | null;
  paidByMemberId: string | null;
  paidBy: { memberId: string; displayName: string } | null;
  status: 'ACTIVE' | 'PAUSED' | 'ENDED';
  nextOccurrences: Array<{ id: string; scheduledDate: string; plannedAmount: string }>;
  createdAt: string;
  updatedAt: string;
};

export type OccurrenceDto = {
  id: string;
  ruleId: string;
  ruleName: string;
  ruleStatus: RecurringRuleDto['status'];
  scheduledDate: string;
  plannedAmount: string;
  status: OccurrenceStatus;
  expenseId: string | null;
  category: CatalogRef;
  resolvedByMemberId: string | null;
  resolvedAt: string | null;
  updatedAt: string;
};

export type CreateRecurringRuleBody = {
  name: string;
  categoryId: string;
  amount: string;
  frequency: RecurringFrequency;
  dayOfMonth?: number;
  startDate: string;
  autoConfirm?: boolean;
  paymentMethodId?: string;
};

export type RuleStatusAction = 'pause' | 'resume' | 'end';

function invalidateRecurring(qc: ReturnType<typeof useQueryClient>, householdId: string) {
  void qc.invalidateQueries({ queryKey: queryKeys.recurringRules(householdId) });
  void qc.invalidateQueries({ queryKey: queryKeys.occurrences(householdId) });
  void qc.invalidateQueries({ queryKey: queryKeys.dashboard(householdId) });
}

export function useRecurringRules(householdId: string) {
  return useQuery({
    queryKey: queryKeys.recurringRules(householdId),
    queryFn: () =>
      apiClient<{ data: RecurringRuleDto[] }>(`/households/${householdId}/recurring-expenses`),
  });
}

export function useCreateRecurringRule(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      body,
      idempotencyKey,
    }: {
      body: CreateRecurringRuleBody;
      idempotencyKey: string;
    }) =>
      apiClient<RecurringRuleDto>(`/households/${householdId}/recurring-expenses`, {
        method: 'POST',
        body,
        idempotencyKey,
      }),
    onSuccess: () => invalidateRecurring(qc, householdId),
  });
}

export function useChangeRuleStatus(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ruleId, action }: { ruleId: string; action: RuleStatusAction }) =>
      apiClient<RecurringRuleDto>(
        `/households/${householdId}/recurring-expenses/${ruleId}/${action}`,
        { method: 'POST' },
      ),
    onSuccess: () => invalidateRecurring(qc, householdId),
  });
}

export function usePlannedOccurrences(householdId: string) {
  return useQuery({
    queryKey: [...queryKeys.occurrences(householdId), { status: 'PLANNED' }],
    queryFn: () =>
      apiClient<{ data: OccurrenceDto[] }>(
        `/households/${householdId}/recurring-occurrences?status=PLANNED`,
      ),
  });
}

export function useConfirmOccurrence(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      occurrenceId,
      idempotencyKey,
    }: {
      occurrenceId: string;
      idempotencyKey: string;
    }) =>
      apiClient<unknown>(
        `/households/${householdId}/recurring-occurrences/${occurrenceId}/confirm`,
        { method: 'POST', body: {}, idempotencyKey },
      ),
    onSuccess: () => {
      invalidateRecurring(qc, householdId);
      void invalidateSpending(qc, householdId);
    },
  });
}

export function useSkipOccurrence(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (occurrenceId: string) =>
      apiClient<OccurrenceDto>(
        `/households/${householdId}/recurring-occurrences/${occurrenceId}/skip`,
        { method: 'POST' },
      ),
    onSuccess: () => invalidateRecurring(qc, householdId),
  });
}
