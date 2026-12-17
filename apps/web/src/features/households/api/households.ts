import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type HouseholdSummary } from '@gharmanager/shared';
import { apiClient } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';

export function useHouseholds() {
  return useQuery({
    queryKey: [...queryKeys.root, 'households'],
    queryFn: () => apiClient<{ data: HouseholdSummary[] }>('/households'),
  });
}

export function useHousehold(householdId: string) {
  return useQuery({
    queryKey: [...queryKeys.household(householdId), 'detail'],
    queryFn: () =>
      apiClient<
        HouseholdSummary & { autoCopyBudget: boolean; memberCount: number }
      >(`/households/${householdId}`),
    enabled: Boolean(householdId),
  });
}

export function useCreateHousehold() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      apiClient<HouseholdSummary>('/households', {
        method: 'POST',
        body: { name },
        idempotencyKey: crypto.randomUUID(),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.me() });
      void qc.invalidateQueries({ queryKey: [...queryKeys.root, 'households'] });
    },
  });
}

export function useUpdateHousehold(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name?: string; autoCopyBudget?: boolean }) =>
      apiClient(`/households/${householdId}`, { method: 'PATCH', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.household(householdId) });
    },
  });
}

export function useTransferOwnership(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { targetMemberId: string; password: string }) =>
      apiClient(`/households/${householdId}/transfer-ownership`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.household(householdId) });
      void qc.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
}

export function useDeleteHousehold(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { confirmName: string; password: string }) =>
      apiClient<{ restorableUntil: string }>(`/households/${householdId}`, {
        method: 'DELETE',
        body,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.me() });
      void qc.invalidateQueries({ queryKey: [...queryKeys.root, 'households'] });
    },
  });
}

export function useRestoreHousehold(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiClient<HouseholdSummary>(`/households/${householdId}/restore`, {
        method: 'POST',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.me() });
      void qc.invalidateQueries({ queryKey: [...queryKeys.root, 'households'] });
      void qc.invalidateQueries({ queryKey: queryKeys.household(householdId) });
    },
  });
}
