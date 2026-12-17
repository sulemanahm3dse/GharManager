'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { ApiError } from '@/lib/api/errors';
import { useCreateHousehold } from '../api/households';

export function OnboardingScreen() {
  const router = useRouter();
  const create = useCreateHousehold();
  const [name, setName] = useState('');
  const [inviteToken, setInviteToken] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const hh = await create.mutateAsync(name);
      router.push(`/h/${hh.id}/dashboard`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create household');
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-10">
      <PageHeader
        title="Set up your household"
        description="Create a new household or join one with an invite link."
      />
      <form className="space-y-4" onSubmit={onCreate}>
        <h2 className="font-display text-xl">Create household</h2>
        <label className="block space-y-2 text-sm">
          <span>Household name</span>
          <Input
            required
            minLength={2}
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ahmed Family"
          />
        </label>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" disabled={create.isPending}>
          Create household
        </Button>
      </form>
      <div className="space-y-4 border-t border-border pt-8">
        <h2 className="font-display text-xl">Have an invite?</h2>
        <label className="block space-y-2 text-sm">
          <span>Invite token or paste the last part of the link</span>
          <Input
            value={inviteToken}
            onChange={(e) => setInviteToken(e.target.value)}
            placeholder="invite token"
          />
        </label>
        <Button
          type="button"
          variant="outline"
          disabled={!inviteToken.trim()}
          onClick={() => router.push(`/invite/${inviteToken.trim()}`)}
        >
          Open invite
        </Button>
      </div>
    </div>
  );
}
