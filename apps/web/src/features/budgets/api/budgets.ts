import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type BudgetStatus } from '@/components/feedback/utilization-bar';
import { apiClient } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { queryKeys } from '@/lib/query/keys';

export type BudgetCategoryLine = {
  categoryId: string;
  name: string;
  archived: boolean;
  limit: string;
  carryIn: string;
  effectiveLimit: string;
  spent: string;
  remaining: string;
  utilizationPct: number | null;
  status: BudgetStatus;
  rolloverEnabled: boolean;
};

export type BudgetView = {
  month: string;
  totalAmount: string;
  effectiveTotal: string;
  allocatedAmount: string;
  unallocatedAmount: string;
  spentTotal: string;
  remaining: string;
  utilizationPct: number | null;
  status: BudgetStatus;
  noLimitSpent: string;
  categories: BudgetCategoryLine[];
  elapsedFraction: number;
  createdAt: string;
  updatedAt: string;
};

export type UpsertBudgetBody = {
  totalAmount: string;
  categories: Array<{ categoryId: string; limitAmount: string; rolloverEnabled?: boolean }>;
  updatedAt?: string;
};

/** Resolves to null when no budget exists for the month. */
export function useBudget(householdId: string, month: string) {
  return useQuery({
    queryKey: queryKeys.budget(householdId, month),
    queryFn: async () => {
      try {
        return await apiClient<BudgetView>(`/households/${householdId}/budgets/${month}`);
      } catch (err) {
        if (err instanceof ApiError && err.code === 'BUDGET_NOT_FOUND') return null;
        throw err;
      }
    },
  });
}

export function useUpsertBudget(householdId: string, month: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpsertBudgetBody) =>
      apiClient<BudgetView>(`/households/${householdId}/budgets/${month}`, {
        method: 'PUT',
        body,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.budgets(householdId) });
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard(householdId) });
      void qc.invalidateQueries({ queryKey: queryKeys.reports(householdId) });
    },
  });
}

export function useCopyBudgetFromPrevious(householdId: string, month: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiClient<BudgetView & { copiedFrom: string; skippedCategoryIds: string[] }>(
        `/households/${householdId}/budgets/${month}/copy-from-previous`,
        { method: 'POST' },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.budgets(householdId) });
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard(householdId) });
      void qc.invalidateQueries({ queryKey: queryKeys.reports(householdId) });
    },
  });
}

export type BudgetHistoryRow = {
  month: string;
  exists: boolean;
  totalAmount: string | null;
  spentTotal: string;
  remaining: string | null;
  utilizationPct: number | null;
  status: BudgetStatus | null;
  metric: string;
};

export function useBudgetHistory(householdId: string, months = 12) {
  return useQuery({
    queryKey: queryKeys.budgetHistory(householdId, months),
    queryFn: () =>
      apiClient<{ data: BudgetHistoryRow[] }>(
        `/households/${householdId}/budgets/history?months=${months}`,
      ),
    enabled: Boolean(householdId),
  });
}
