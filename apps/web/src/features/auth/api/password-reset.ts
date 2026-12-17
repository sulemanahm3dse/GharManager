import { useMutation } from '@tanstack/react-query';
import { apiClient } from '@/lib/api/client';

export function useRequestPasswordReset() {
  return useMutation({
    mutationFn: (email: string) =>
      apiClient('/auth/password-reset/request', {
        method: 'POST',
        body: { email },
      }),
  });
}

export function useConfirmPasswordReset() {
  return useMutation({
    mutationFn: (input: { token: string; newPassword: string }) =>
      apiClient('/auth/password-reset/confirm', {
        method: 'POST',
        body: input,
      }),
  });
}
