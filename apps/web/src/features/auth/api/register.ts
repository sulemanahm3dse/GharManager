import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type RegisterBody, type HouseholdSummary, type UserPublic } from '@gharmanager/shared';
import { apiClient } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';

export function useRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RegisterBody) =>
      apiClient<{ user: UserPublic; households: HouseholdSummary[] }>('/auth/register', {
        method: 'POST',
        body: input,
      }),
    onSuccess: (data) => {
      qc.setQueryData(queryKeys.me(), data);
    },
  });
}
