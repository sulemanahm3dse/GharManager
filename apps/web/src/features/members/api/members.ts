import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type Member } from '@gharmanager/shared';
import { apiClient } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';

export function useMembers(householdId: string) {
  return useQuery({
    queryKey: [...queryKeys.household(householdId), 'members'],
    queryFn: () => apiClient<{ data: Member[] }>(`/households/${householdId}/members`),
  });
}

export function useInvitations(householdId: string) {
  return useQuery({
    queryKey: [...queryKeys.household(householdId), 'invitations'],
    queryFn: () =>
      apiClient<{
        data: Array<{
          id: string;
          role: string;
          email: string | null;
          status: string;
          expiresAt: string;
        }>;
      }>(`/households/${householdId}/invitations`),
  });
}

export function useCreateInvitation(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { role: 'ADMIN' | 'MEMBER'; email?: string; maxUses?: number }) =>
      apiClient<{ link: string; id: string }>(`/households/${householdId}/invitations`, {
        method: 'POST',
        body,
        idempotencyKey: crypto.randomUUID(),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: [...queryKeys.household(householdId), 'invitations'],
      });
    },
  });
}

export function useRevokeInvitation(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) =>
      apiClient(`/households/${householdId}/invitations/${invitationId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: [...queryKeys.household(householdId), 'invitations'],
      });
    },
  });
}

export function useUpdateMember(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      memberId: string;
      role?: 'ADMIN' | 'MEMBER';
      displayName?: string;
    }) =>
      apiClient(`/households/${householdId}/members/${input.memberId}`, {
        method: 'PATCH',
        body: { role: input.role, displayName: input.displayName },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: [...queryKeys.household(householdId), 'members'],
      });
    },
  });
}

export function useRemoveMember(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (memberId: string) =>
      apiClient(`/households/${householdId}/members/${memberId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: [...queryKeys.household(householdId), 'members'],
      });
    },
  });
}

export function useLeaveHousehold(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiClient(`/households/${householdId}/members/me/leave`, { method: 'POST' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
}

export function usePreviewInvite(token: string) {
  return useQuery({
    queryKey: [...queryKeys.root, 'invite-preview', token],
    queryFn: () =>
      apiClient<{
        householdName: string;
        inviterName: string;
        role: string;
        expiresAt: string;
      }>(`/invitations/preview?token=${encodeURIComponent(token)}`),
    enabled: Boolean(token),
    retry: false,
  });
}

export function useAcceptInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (token: string) =>
      apiClient<{ household: { id: string }; role: string }>('/invitations/accept', {
        method: 'POST',
        body: { token },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
}
