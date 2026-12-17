import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type LoginBody, type HouseholdSummary, type UserPublic } from '@gharmanager/shared';
import { apiClient } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginBody) =>
      apiClient<{ user: UserPublic; households: HouseholdSummary[] }>('/auth/login', {
        method: 'POST',
        body: input,
      }),
    onSuccess: (data) => {
      qc.setQueryData(queryKeys.me(), data);
    },
  });
}
