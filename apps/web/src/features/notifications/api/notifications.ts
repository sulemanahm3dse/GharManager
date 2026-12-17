import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type UpdateNotificationPreferenceInput } from '@gharmanager/shared';
import { apiClient } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';

export type NotificationDto = {
  id: string;
  householdId: string | null;
  type: string;
  title: string;
  body: string | null;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
};

export type NotificationPreferenceDto = {
  householdId: string;
  pushEnabled: boolean;
  emailEnabled: boolean;
  billLeadDays: number;
  quietStart: string | null;
  quietEnd: string | null;
};

const PAGE_SIZE = 20;

export function useNotifications(opts?: { unread?: boolean; householdId?: string }) {
  return useInfiniteQuery({
    queryKey: queryKeys.notifications(opts),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
      if (opts?.unread) params.set('unread', 'true');
      if (opts?.householdId) params.set('householdId', opts.householdId);
      if (pageParam) params.set('cursor', pageParam);
      return apiClient<{
        data: NotificationDto[];
        page: { nextCursor: string | null; hasMore: boolean };
      }>(`/notifications?${params}`);
    },
    getNextPageParam: (last) => (last.page.hasMore ? last.page.nextCursor : null),
  });
}

export function useUnreadCount(householdId?: string) {
  return useQuery({
    queryKey: queryKeys.unreadCount(householdId),
    queryFn: () => {
      const params = new URLSearchParams();
      if (householdId) params.set('householdId', householdId);
      const qs = params.toString();
      return apiClient<{ count: number }>(`/notifications/unread-count${qs ? `?${qs}` : ''}`);
    },
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiClient<void>(`/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.notificationsRoot() });
      void qc.invalidateQueries({ queryKey: [...queryKeys.root, 'unread-count'] });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (householdId?: string) => {
      const params = new URLSearchParams();
      if (householdId) params.set('householdId', householdId);
      const qs = params.toString();
      return apiClient<void>(`/notifications/read-all${qs ? `?${qs}` : ''}`, { method: 'POST' });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.notificationsRoot() });
      void qc.invalidateQueries({ queryKey: [...queryKeys.root, 'unread-count'] });
    },
  });
}

export function useNotificationPreferences(householdId: string) {
  return useQuery({
    queryKey: queryKeys.notificationPrefs(householdId),
    queryFn: () =>
      apiClient<NotificationPreferenceDto>(
        `/users/me/notification-preferences/${householdId}`,
      ),
    enabled: Boolean(householdId),
  });
}

export function useUpdateNotificationPreferences(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateNotificationPreferenceInput) =>
      apiClient<NotificationPreferenceDto>(
        `/users/me/notification-preferences/${householdId}`,
        { method: 'PATCH', body },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.notificationPrefs(householdId) });
    },
  });
}

export function usePushPublicKey() {
  return useQuery({
    queryKey: [...queryKeys.root, 'push-public-key'],
    queryFn: () => apiClient<{ publicKey: string }>('/push/public-key'),
    retry: false,
    staleTime: 60 * 60_000,
  });
}

export function useRegisterPushSubscription() {
  return useMutation({
    mutationFn: (body: {
      endpoint: string;
      keys: { p256dh: string; auth: string };
      userAgent?: string;
    }) =>
      apiClient<{ id: string }>('/push-subscriptions', {
        method: 'POST',
        body,
      }),
  });
}

export function useRemovePushSubscription() {
  return useMutation({
    mutationFn: (id: string) =>
      apiClient<void>(`/push-subscriptions/${id}`, { method: 'DELETE' }),
  });
}
