'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AuthCardLayout } from './auth-card-layout';
import { ApiError } from '@/lib/api/errors';
import { t } from '@/lib/i18n/t';
import { useLogin } from '../api/login';

export function LoginScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const login = useLogin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const result = await login.mutateAsync({ email, password });
      const returnTo = params.get('returnTo');
      const invite = params.get('invite');
      if (invite) {
        router.push(`/invite/${invite}`);
        return;
      }
      if (returnTo) {
        router.push(returnTo);
        return;
      }
      if (result.households[0]) {
        router.push(`/h/${result.households[0].id}/dashboard`);
      } else {
        router.push('/onboarding');
      }
    } catch (err) {
      setError(err instanceof ApiError ? t(errorMessage(err.code)) : t('error.INTERNAL_ERROR'));
    }
  }

  return (
    <AuthCardLayout
      title="Welcome back"
      description="Sign in to manage your household."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href="/forgot-password" className="text-primary underline-offset-4 hover:underline">
            Forgot password?
          </Link>
          <span>
            No account yet?{' '}
            <Link href="/register" className="text-primary underline-offset-4 hover:underline">
              Create one
            </Link>
          </span>
        </div>
      }
    >
      <form className="space-y-4" onSubmit={onSubmit}>
        <label className="block space-y-1.5 text-sm font-medium">
          <span>Email</span>
          <Input
            type="email"
            name="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="block space-y-1.5 text-sm font-medium">
          <span>Password</span>
          <Input
            type="password"
            name="password"
            autoComplete="current-password"
            placeholder="••••••••"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" className="w-full" disabled={login.isPending}>
          {login.isPending ? 'Signing in…' : 'Log in'}
        </Button>
      </form>
    </AuthCardLayout>
  );
}

function errorMessage(code: string) {
  if (code === 'INVALID_CREDENTIALS') return 'error.UNAUTHORIZED';
  return `error.${code}`;
}
