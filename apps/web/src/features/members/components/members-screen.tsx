'use client';

import { useState } from 'react';
import { can } from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/feedback/empty-state';
import { useHousehold } from '@/features/households/api/households';
import { useCurrentUser } from '@/features/auth';
import {
  useCreateInvitation,
  useInvitations,
  useLeaveHousehold,
  useMembers,
  useRemoveMember,
  useRevokeInvitation,
  useUpdateMember,
} from '../api/members';

export function MembersScreen({ householdId }: { householdId: string }) {
  const { data: hh } = useHousehold(householdId);
  const { data: me } = useCurrentUser();
  const members = useMembers(householdId);
  const invitations = useInvitations(householdId);
  const createInvite = useCreateInvitation(householdId);
  const revokeInvite = useRevokeInvitation(householdId);
  const updateMember = useUpdateMember(householdId);
  const removeMember = useRemoveMember(householdId);
  const leave = useLeaveHousehold(householdId);

  const role = hh?.role ?? 'MEMBER';
  const [inviteRole, setInviteRole] = useState<'ADMIN' | 'MEMBER'>('MEMBER');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteLink, setInviteLink] = useState<string | null>(null);

  async function onInvite(e: React.FormEvent) {
    e.preventDefault();
    const result = await createInvite.mutateAsync({
      role: inviteRole,
      email: inviteEmail || undefined,
    });
    setInviteLink(result.link);
  }

  if (!members.data) {
    return <p className="text-sm text-muted-foreground">Loading members…</p>;
  }

  return (
    <div className="space-y-8">
      <PageHeader title="Members" description="Invite family and manage roles." />

      <section className="space-y-3">
        {members.data.data.map((m) => (
          <div
            key={m.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3"
          >
            <div>
              <p className="font-medium">{m.displayName ?? m.fullName ?? 'Member'}</p>
              <p className="text-sm text-muted-foreground">
                {m.email} · {m.role}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {can(role, 'members.change_role') && m.role !== 'OWNER' ? (
                <select
                  className="h-11 rounded-md border border-border bg-background px-2 text-sm"
                  value={m.role}
                  onChange={(e) =>
                    void updateMember.mutateAsync({
                      memberId: m.id,
                      role: e.target.value as 'ADMIN' | 'MEMBER',
                    })
                  }
                >
                  <option value="ADMIN">ADMIN</option>
                  <option value="MEMBER">MEMBER</option>
                </select>
              ) : null}
              {can(role, 'members.remove') && m.role !== 'OWNER' && m.userId !== me?.user.id ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void removeMember.mutateAsync(m.id)}
                >
                  Remove
                </Button>
              ) : null}
            </div>
          </div>
        ))}
      </section>

      {can(role, 'members.invite') ? (
        <section className="space-y-4">
          <h2 className="font-display text-xl">Invite someone</h2>
          <form className="flex flex-col gap-3 sm:flex-row" onSubmit={onInvite}>
            <select
              className="h-11 rounded-md border border-border bg-background px-2 text-sm"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as 'ADMIN' | 'MEMBER')}
            >
              {role === 'OWNER' ? <option value="ADMIN">ADMIN</option> : null}
              <option value="MEMBER">MEMBER</option>
            </select>
            <Input
              type="email"
              placeholder="Email (optional)"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
            />
            <Button type="submit" disabled={createInvite.isPending}>
              Create invite
            </Button>
          </form>
          {inviteLink ? (
            <p className="break-all rounded-md bg-muted p-3 text-sm">
              Share this link once: {inviteLink}
            </p>
          ) : null}
          {invitations.data?.data.length ? (
            <ul className="space-y-2 text-sm">
              {invitations.data.data.map((inv) => (
                <li key={inv.id} className="flex items-center justify-between gap-2">
                  <span>
                    {inv.role} · {inv.status} · expires {new Date(inv.expiresAt).toLocaleDateString()}
                  </span>
                  {inv.status === 'PENDING' ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void revokeInvite.mutateAsync(inv.id)}
                    >
                      Revoke
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No pending invites" body="Create a link to invite someone." />
          )}
        </section>
      ) : null}

      {role !== 'OWNER' ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => void leave.mutateAsync().then(() => (window.location.href = '/onboarding'))}
        >
          Leave household
        </Button>
      ) : null}
    </div>
  );
}
