import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type CreateReminderInput,
  type ReminderType,
  type UpdateReminderInput,
} from '@gharmanager/shared';
import { apiClient } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';

export type CalendarEventDto = {
  date: string;
  type: 'BILL_DUE' | 'RECURRING_PLANNED' | 'MAINTENANCE_DUE' | 'SHOPPING_PLANNED' | 'REMINDER';
  title: string;
  entityType: string;
  entityId: string;
  amount: string | null;
  status: string;
  isOverdue: boolean;
};

export type ReminderDto = {
  id: string;
  type: ReminderType;
  title: string;
  body: string | null;
  audience: 'HOUSEHOLD' | 'MEMBER';
  targetMemberId: string | null;
  fireAt: string;
  nextFireAt: string | null;
  recurrence: { unit: string; every: number } | null;
  status: string;
  createdByMemberId: string;
  createdAt: string;
  updatedAt: string;
};

export function useCalendar(householdId: string, from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.calendar(householdId, from, to),
    queryFn: () =>
      apiClient<{ data: CalendarEventDto[] }>(
        `/households/${householdId}/calendar?from=${from}&to=${to}`,
      ),
    enabled: enabled && !!from && !!to,
  });
}

export function useReminders(householdId: string, type?: ReminderType) {
  const params = new URLSearchParams();
  if (type) params.set('type', type);
  const qs = params.toString();
  return useQuery({
    queryKey: queryKeys.reminders(householdId, type),
    queryFn: () =>
      apiClient<{
        data: ReminderDto[];
        meta: { customCount: number; customLimit: number };
      }>(`/households/${householdId}/reminders${qs ? `?${qs}` : ''}`),
  });
}

export function useCreateReminder(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateReminderInput) =>
      apiClient<ReminderDto>(`/households/${householdId}/reminders`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.reminders(householdId) });
      void qc.invalidateQueries({ queryKey: [...queryKeys.household(householdId), 'calendar'] });
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard(householdId) });
    },
  });
}

export function useUpdateReminder(householdId: string, reminderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateReminderInput) =>
      apiClient<ReminderDto>(`/households/${householdId}/reminders/${reminderId}`, {
        method: 'PATCH',
        body,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.reminders(householdId) });
      void qc.invalidateQueries({ queryKey: [...queryKeys.household(householdId), 'calendar'] });
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard(householdId) });
    },
  });
}

export function useCancelReminder(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reminderId: string) =>
      apiClient<ReminderDto>(`/households/${householdId}/reminders/${reminderId}/cancel`, {
        method: 'POST',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.reminders(householdId) });
      void qc.invalidateQueries({ queryKey: [...queryKeys.household(householdId), 'calendar'] });
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard(householdId) });
    },
  });
}
