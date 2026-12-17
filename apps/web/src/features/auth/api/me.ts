import { useQuery } from '@tanstack/react-query';
import { type HouseholdSummary, type UserPublic } from '@gharmanager/shared';
import { apiClient } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';

export type MeResponse = {
  user: UserPublic;
  households: HouseholdSummary[];
  deletionScheduledFor?: string;
};

export function useCurrentUser(enabled = true) {
  return useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => apiClient<MeResponse>('/users/me'),
    enabled,
    retry: false,
  });
}
