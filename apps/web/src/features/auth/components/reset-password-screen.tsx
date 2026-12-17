'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { ApiError } from '@/lib/api/errors';
import { useConfirmPasswordReset } from '../api/password-reset';

export function ResetPasswordScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const confirm = useConfirmPasswordReset();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await confirm.mutateAsync({ token, newPassword: password });
      router.push('/login');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.code === 'WEAK_PASSWORD'
            ? 'Choose a stronger password.'
            : 'This reset link is invalid or expired.'
          : 'Something went wrong.',
      );
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <PageHeader title="Choose a new password" description="Enter a new password for your account." />
      <form className="space-y-4" onSubmit={onSubmit}>
        <label className="block space-y-2 text-sm">
          <span>New password</span>
          <Input
            type="password"
            required
            minLength={10}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" className="w-full" disabled={!token || confirm.isPending}>
          Update password
        </Button>
      </form>
      <p className="mt-6 text-sm">
        <Link href="/login" className="text-primary underline-offset-4 hover:underline">
          Back to login
        </Link>
      </p>
    </div>
  );
}
