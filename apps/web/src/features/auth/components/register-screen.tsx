'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { AuthCardLayout } from './auth-card-layout';
import { ApiError } from '@/lib/api/errors';
import { t } from '@/lib/i18n/t';
import { useRegister } from '../api/register';

export function RegisterScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const register = useRegister();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!acceptTerms) {
      setError('You must accept the terms.');
      return;
    }
    try {
      await register.mutateAsync({
        fullName,
        email,
        password,
        acceptTerms: true,
      });
      const invite = params.get('invite');
      router.push(invite ? `/invite/${invite}` : '/onboarding');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(
          err.code === 'EMAIL_TAKEN'
            ? 'That email is already registered.'
            : err.code === 'WEAK_PASSWORD'
              ? 'Choose a stronger password (10+ characters).'
              : t(`error.${err.code}`),
        );
      } else {
        setError(t('error.INTERNAL_ERROR'));
      }
    }
  }

  return (
    <AuthCardLayout
      title="Create your account"
      description="Start managing your household in minutes."
      footer={
        <span>
          Already registered?{' '}
          <Link href="/login" className="text-primary underline-offset-4 hover:underline">
            Log in
          </Link>
        </span>
      }
    >
      <form className="space-y-4" onSubmit={onSubmit}>
        <label className="block space-y-1.5 text-sm font-medium">
          <span>Full name</span>
          <Input
            name="fullName"
            placeholder="Suleman Ahmed"
            required
            minLength={2}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </label>
        <label className="block space-y-1.5 text-sm font-medium">
          <span>Email</span>
          <Input
            type="email"
            name="email"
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
            placeholder="At least 10 characters"
            required
            minLength={10}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <div className="flex items-start gap-2 text-sm">
          <Checkbox
            id="accept-terms"
            className="mt-1"
            checked={acceptTerms}
            onCheckedChange={(v) => setAcceptTerms(v === true)}
          />
          <Label htmlFor="accept-terms" className="font-normal leading-5">
            I accept the terms of use
          </Label>
        </div>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" className="w-full" disabled={register.isPending}>
          {register.isPending ? 'Creating…' : 'Create account'}
        </Button>
      </form>
    </AuthCardLayout>
  );
}
