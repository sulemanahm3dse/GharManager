import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type CompleteMaintenanceTaskInput,
  type CreateMaintenanceTaskInput,
  type MaintenanceTaskStatus,
  type UpdateMaintenanceTaskInput,
  type VoidMaintenanceCompletionInput,
} from '@gharmanager/shared';
import { apiClient } from '@/lib/api/client';
import { invalidateSpending } from '@/lib/query/invalidation';
import { queryKeys } from '@/lib/query/keys';

export type MaintenanceRecurrenceDto = {
  unit: 'DAY' | 'WEEK' | 'MONTH' | 'YEAR';
  every: number;
  basis: 'FROM_COMPLETION' | 'FIXED';
  anchorDay: number | null;
};

export type MaintenanceCompletionDto = {
  id: string;
  maintenanceTaskId: string;
  completedOn: string;
  actualCost: string | null;
  expenseId: string | null;
  notes: string | null;
  previousDueDate: string;
  status: 'ACTIVE' | 'VOID';
  voidedAt: string | null;
  voidReason: string | null;
  completedByMemberId: string;
  createdAt: string;
  updatedAt: string;
};

export type MaintenanceTaskDto = {
  id: string;
  title: string;
  category: string;
  description: string | null;
  dueDate: string;
  estimatedCost: string | null;
  status: MaintenanceTaskStatus;
  recurrence: MaintenanceRecurrenceDto | null;
  isOverdue: boolean;
  nextDueIn: number | null;
  createdByMemberId: string;
  createdAt: string;
  updatedAt: string;
  completions?: MaintenanceCompletionDto[];
};

export type MaintenanceTaskDetailDto = MaintenanceTaskDto & {
  completions: MaintenanceCompletionDto[];
};

export type CompleteMaintenanceResult = {
  completion: MaintenanceCompletionDto;
  task: MaintenanceTaskDetailDto;
  nextDueDate: string | null;
  expense: { id: string; amount: string } | null;
};

export type TaskListFilters = {
  status?: MaintenanceTaskStatus;
  overdue?: boolean;
  category?: string;
};

function invalidateMaintenance(qc: ReturnType<typeof useQueryClient>, householdId: string) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.maintenance(householdId) }),
    qc.invalidateQueries({ queryKey: queryKeys.dashboard(householdId) }),
    qc.invalidateQueries({ queryKey: [...queryKeys.household(householdId), 'calendar'] }),
  ]);
}

export function useMaintenanceSuggestions(householdId: string) {
  return useQuery({
    queryKey: queryKeys.maintenanceSuggestions(householdId),
    queryFn: () =>
      apiClient<{ data: string[] }>(`/households/${householdId}/maintenance/suggestions`),
  });
}

export function useMaintenanceTasks(householdId: string, filters: TaskListFilters = {}) {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.overdue === true) params.set('overdue', 'true');
  if (filters.overdue === false) params.set('overdue', 'false');
  if (filters.category) params.set('category', filters.category);
  const qs = params.toString();
  return useQuery({
    queryKey: queryKeys.maintenanceTasks(householdId, filters),
    queryFn: () =>
      apiClient<{
        data: MaintenanceTaskDto[];
        meta: { pendingCount: number; pendingLimit: number };
      }>(`/households/${householdId}/maintenance-tasks${qs ? `?${qs}` : ''}`),
  });
}

export function useMaintenanceTask(householdId: string, taskId: string) {
  return useQuery({
    queryKey: queryKeys.maintenanceTask(householdId, taskId),
    queryFn: () =>
      apiClient<MaintenanceTaskDetailDto>(
        `/households/${householdId}/maintenance-tasks/${taskId}`,
      ),
  });
}

export function useCreateMaintenanceTask(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateMaintenanceTaskInput) =>
      apiClient<MaintenanceTaskDto>(`/households/${householdId}/maintenance-tasks`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => void invalidateMaintenance(qc, householdId),
  });
}

export function useUpdateMaintenanceTask(householdId: string, taskId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateMaintenanceTaskInput) =>
      apiClient<MaintenanceTaskDetailDto>(
        `/households/${householdId}/maintenance-tasks/${taskId}`,
        { method: 'PATCH', body },
      ),
    onSuccess: () => void invalidateMaintenance(qc, householdId),
  });
}

export function useCancelMaintenanceTask(householdId: string, taskId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiClient<MaintenanceTaskDetailDto>(
        `/households/${householdId}/maintenance-tasks/${taskId}/cancel`,
        { method: 'POST' },
      ),
    onSuccess: () => void invalidateMaintenance(qc, householdId),
  });
}

export function useCompleteMaintenanceTask(householdId: string, taskId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      body,
      idempotencyKey,
    }: {
      body: CompleteMaintenanceTaskInput;
      idempotencyKey: string;
    }) =>
      apiClient<CompleteMaintenanceResult>(
        `/households/${householdId}/maintenance-tasks/${taskId}/complete`,
        { method: 'POST', body, idempotencyKey },
      ),
    onSuccess: async (result) => {
      await invalidateMaintenance(qc, householdId);
      if (result.expense) await invalidateSpending(qc, householdId);
    },
  });
}

export function useVoidMaintenanceCompletion(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      completionId,
      body,
    }: {
      completionId: string;
      body: VoidMaintenanceCompletionInput;
    }) =>
      apiClient<{ completion: MaintenanceCompletionDto; task: MaintenanceTaskDetailDto }>(
        `/households/${householdId}/maintenance-completions/${completionId}/void`,
        { method: 'POST', body },
      ),
    onSuccess: async (result) => {
      await invalidateMaintenance(qc, householdId);
      if (result.completion.expenseId) await invalidateSpending(qc, householdId);
    },
  });
}
