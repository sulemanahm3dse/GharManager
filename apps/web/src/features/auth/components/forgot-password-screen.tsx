'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { ApiError } from '@/lib/api/errors';
import { useRequestPasswordReset } from '../api/password-reset';

export function ForgotPasswordScreen() {
  const request = useRequestPasswordReset();
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await request.mutateAsync(email);
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'FEATURE_UNAVAILABLE') {
        setError('Password reset by email is not configured yet. Ask your admin to enable SMTP.');
      } else {
        setError('Something went wrong. Try again.');
      }
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <PageHeader
        title="Reset password"
        description="We will email a reset link if that account exists and email is configured."
      />
      {done ? (
        <p className="text-sm text-muted-foreground">
          If an account exists for that email, a reset message was sent.
        </p>
      ) : (
        <form className="space-y-4" onSubmit={onSubmit}>
          <label className="block space-y-2 text-sm">
            <span>Email</span>
            <Input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <Button type="submit" className="w-full" disabled={request.isPending}>
            Send reset link
          </Button>
        </form>
      )}
      <p className="mt-6 text-sm">
        <Link href="/login" className="text-primary underline-offset-4 hover:underline">
          Back to login
        </Link>
      </p>
    </div>
  );
}
