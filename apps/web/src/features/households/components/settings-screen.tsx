'use client';

import Link from 'next/link';
import { useState } from 'react';
import { can } from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { SelectField } from '@/components/forms/select-field';
import { PageHeader } from '@/components/layout/page-header';
import { useMembers } from '@/features/members/api/members';
import { useRouter } from 'next/navigation';
import { ApiError, errorText } from '@/lib/api/errors';
import {
  useDeleteHousehold,
  useHousehold,
  useTransferOwnership,
  useUpdateHousehold,
} from '../api/households';

export function SettingsScreen({ householdId }: { householdId: string }) {
  const { data: hh } = useHousehold(householdId);
  const update = useUpdateHousehold(householdId);
  const transfer = useTransferOwnership(householdId);
  const deleteHousehold = useDeleteHousehold(householdId);
  const members = useMembers(householdId);
  const router = useRouter();
  const [name, setName] = useState('');
  const [autoCopy, setAutoCopy] = useState(true);
  const [targetMemberId, setTargetMemberId] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [confirmName, setConfirmName] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [restorableUntil, setRestorableUntil] = useState<string | null>(null);

  if (!hh) return <p className="text-sm text-muted-foreground">Loading…</p>;

  const role = hh.role;
  const nameValue = name || hh.name;
  const autoValue = name ? autoCopy : hh.autoCopyBudget;

  return (
    <div className="space-y-8">
      <PageHeader title="Household settings" description="Name, budget defaults, and ownership." />

      {can(role, 'household.update') ? (
        <form
          className="max-w-md space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void update
              .mutateAsync({ name: nameValue, autoCopyBudget: autoValue })
              .then(() => setMessage('Saved'));
          }}
        >
          <label className="block space-y-2 text-sm">
            <span>Name</span>
            <Input
              value={name || hh.name}
              onChange={(e) => setName(e.target.value)}
              minLength={2}
              maxLength={60}
            />
          </label>
          <div className="flex items-center gap-2 text-sm">
            <Checkbox
              id="auto-copy-budget"
              checked={name ? autoCopy : hh.autoCopyBudget}
              onCheckedChange={(v) => {
                setName(name || hh.name);
                setAutoCopy(v === true);
              }}
            />
            <Label htmlFor="auto-copy-budget">Auto-copy monthly budget</Label>
          </div>
          <Button type="submit" disabled={update.isPending}>
            Save settings
          </Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">Only admins can edit settings.</p>
      )}

      <section className="max-w-md space-y-3 border-t border-border pt-8">
        <h2 className="font-display text-xl">Categories & payment methods</h2>
        <p className="text-sm text-muted-foreground">
          Rename, add, or archive the options shown when recording an expense.
        </p>
        <Button asChild variant="outline">
          <Link href={`/h/${householdId}/settings/catalog`}>Manage categories & payment methods</Link>
        </Button>
      </section>

      {can(role, 'ownership.transfer') ? (
        <section className="max-w-md space-y-4 border-t border-border pt-8">
          <h2 className="font-display text-xl text-danger">Transfer ownership</h2>
          <label className="block space-y-2 text-sm">
            <span>New owner</span>
            <SelectField
              className="w-full"
              value={targetMemberId}
              onValueChange={setTargetMemberId}
              emptyLabel="Select member"
              items={(members.data?.data ?? [])
                .filter((m) => m.role !== 'OWNER')
                .map((m) => ({
                  value: m.id,
                  label: `${m.displayName ?? m.fullName} (${m.role})`,
                }))}
            />
          </label>
          <label className="block space-y-2 text-sm">
            <span>Confirm with your password</span>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={!targetMemberId || !password || transfer.isPending}
            onClick={() =>
              void transfer.mutateAsync({ targetMemberId, password }).then(() => {
                setMessage('Ownership transferred');
                setPassword('');
              })
            }
          >
            Transfer ownership
          </Button>
        </section>
      ) : null}

      {can(role, 'ownership.transfer') ? (
        <section className="max-w-md space-y-4 border-t border-border pt-8">
          <h2 className="font-display text-xl text-danger">Delete household</h2>
          <p className="text-sm text-muted-foreground">
            Soft-deletes for 30 days. Type the household name and confirm with your password.
          </p>
          <label className="block space-y-2 text-sm">
            <span>Household name</span>
            <Input
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
              placeholder={hh.name}
            />
          </label>
          <label className="block space-y-2 text-sm">
            <span>Password</span>
            <Input
              type="password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
            />
          </label>
          {deleteError ? <p className="text-sm text-danger">{deleteError}</p> : null}
          {restorableUntil ? (
            <p className="text-sm text-muted-foreground">
              Restorable until {new Date(restorableUntil).toLocaleString()}. Restore from Profile.
            </p>
          ) : null}
          <Button
            type="button"
            variant="outline"
            disabled={
              !confirmName.trim() || !deletePassword || deleteHousehold.isPending
            }
            onClick={() => {
              setDeleteError(null);
              deleteHousehold
                .mutateAsync({ confirmName: confirmName.trim(), password: deletePassword })
                .then((res) => {
                  setRestorableUntil(res.restorableUntil);
                  setDeletePassword('');
                  router.push('/profile');
                })
                .catch((err: unknown) => {
                  if (err instanceof ApiError && err.code === 'CONFIRMATION_MISMATCH') {
                    setDeleteError('Household name does not match.');
                    return;
                  }
                  setDeleteError(errorText(err, 'Could not schedule deletion.'));
                });
            }}
          >
            Schedule household deletion
          </Button>
        </section>
      ) : null}

      {message ? <p className="text-sm text-success">{message}</p> : null}
    </div>
  );
}
