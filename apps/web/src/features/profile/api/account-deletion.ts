import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type UserPublic } from '@gharmanager/shared';
import { apiClient } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';

export function useRequestAccountDeletion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      password: string;
      confirmation: 'DELETE';
      deleteSoleHouseholds: boolean;
    }) =>
      apiClient<{ scheduledFor: string }>('/users/me', {
        method: 'DELETE',
        body,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
}

export function useCancelAccountDeletion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiClient<UserPublic>('/users/me/cancel-deletion', { method: 'POST' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
}
