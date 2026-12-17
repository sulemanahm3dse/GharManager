import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiClient<void>('/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: queryKeys.me() });
    },
  });
}
