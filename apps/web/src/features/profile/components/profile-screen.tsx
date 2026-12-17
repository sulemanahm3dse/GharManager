'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/layout/page-header';
import { useCurrentUser, useLogout } from '@/features/auth';
import { NotificationPrefsSection } from '@/features/notifications';
import {
  useRestoreHousehold,
} from '@/features/households/api/households';
import { useRequestAccountDeletion } from '@/features/profile/api/account-deletion';
import { ApiError, errorText } from '@/lib/api/errors';
import { apiClient } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';
import { useRouter } from 'next/navigation';

export function ProfileScreen() {
  const { data } = useCurrentUser();
  const logout = useLogout();
  const router = useRouter();
  const qc = useQueryClient();
  const [fullName, setFullName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleteSole, setDeleteSole] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteInfo, setDeleteInfo] = useState<string | null>(null);
  const requestDeletion = useRequestAccountDeletion();

  const sessions = useQuery({
    queryKey: [...queryKeys.root, 'sessions'],
    queryFn: () =>
      apiClient<{
        data: Array<{ id: string; userAgent: string | null; lastUsedAt: string; current: boolean }>;
      }>('/users/me/sessions'),
  });

  const saveProfile = useMutation({
    mutationFn: (body: { fullName: string }) =>
      apiClient('/users/me', { method: 'PATCH', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.me() });
      setMessage('Profile saved');
    },
  });

  const changePassword = useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) =>
      apiClient('/users/me/password', { method: 'POST', body }),
    onSuccess: () => {
      setMessage('Password updated');
      setCurrentPassword('');
      setNewPassword('');
    },
  });

  const revoke = useMutation({
    mutationFn: (sessionId: string) =>
      apiClient(`/users/me/sessions/${sessionId}`, { method: 'DELETE' }),
    onSuccess: () => void sessions.refetch(),
  });

  if (!data) return null;

  return (
    <div className="space-y-8">
      <PageHeader title="Your profile" description={data.user.email} />

      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void saveProfile.mutateAsync({ fullName: fullName || data.user.fullName });
        }}
      >
        <label className="block space-y-2 text-sm">
          <span>Full name</span>
          <Input
            value={fullName || data.user.fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </label>
        <p className="text-sm text-muted-foreground">
          Email verification: {data.user.emailVerified ? 'Verified' : 'Not verified (soft)'}
        </p>
        <Button type="submit">Save profile</Button>
      </form>

      <form
        className="space-y-4 border-t border-border pt-8"
        onSubmit={(e) => {
          e.preventDefault();
          void changePassword.mutateAsync({ currentPassword, newPassword });
        }}
      >
        <h2 className="font-display text-xl">Change password</h2>
        <Input
          type="password"
          placeholder="Current password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          required
        />
        <Input
          type="password"
          placeholder="New password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
          minLength={10}
        />
        <Button type="submit">Update password</Button>
      </form>

      <section className="space-y-4 border-t border-border pt-8">
        <h2 className="font-display text-xl">Notification settings</h2>
        <p className="text-sm text-muted-foreground">
          Preferences are per household. Browser push is opt-in from each household block.
        </p>
        {data.households.filter((h) => !h.deletedAt).map((h) => (
          <NotificationPrefsSection
            key={h.id}
            householdId={h.id}
            householdName={h.name}
            enablePush
          />
        ))}
        {data.households.filter((h) => !h.deletedAt).length === 0 ? (
          <p className="text-sm text-muted-foreground">Join or create a household first.</p>
        ) : null}
      </section>

      <section className="space-y-3 border-t border-border pt-8">
        <h2 className="font-display text-xl">Sessions</h2>
        {sessions.data?.data.map((s) => (
          <div key={s.id} className="flex items-center justify-between gap-2 text-sm">
            <span>
              {s.userAgent ?? 'Unknown device'}
              {s.current ? ' (this device)' : ''} · {new Date(s.lastUsedAt).toLocaleString()}
            </span>
            {!s.current ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => void revoke.mutateAsync(s.id)}>
                Revoke
              </Button>
            ) : null}
          </div>
        ))}
      </section>

      <PendingHouseholds households={data.households} />

      <section className="max-w-md space-y-4 border-t border-border pt-8">
        <h2 className="font-display text-xl text-danger">Delete account</h2>
        <p className="text-sm text-muted-foreground">
          Starts a 7-day cooling-off period. Type DELETE and confirm with your password.
        </p>
        <label className="block space-y-2 text-sm">
          <span>Password</span>
          <Input
            type="password"
            value={deletePassword}
            onChange={(e) => setDeletePassword(e.target.value)}
          />
        </label>
        <label className="block space-y-2 text-sm">
          <span>Type DELETE to confirm</span>
          <Input value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} />
        </label>
        <div className="flex items-center gap-2 text-sm">
          <Checkbox
            id="delete-sole"
            checked={deleteSole}
            onCheckedChange={(v) => setDeleteSole(v === true)}
          />
          <Label htmlFor="delete-sole" className="font-normal">
            Also delete households I own alone
          </Label>
        </div>
        {deleteError ? <p className="text-sm text-danger">{deleteError}</p> : null}
        {deleteInfo ? <p className="text-sm text-muted-foreground">{deleteInfo}</p> : null}
        <Button
          type="button"
          variant="outline"
          disabled={
            deleteConfirm !== 'DELETE' || !deletePassword || requestDeletion.isPending
          }
          onClick={() => {
            setDeleteError(null);
            setDeleteInfo(null);
            requestDeletion
              .mutateAsync({
                password: deletePassword,
                confirmation: 'DELETE',
                deleteSoleHouseholds: deleteSole,
              })
              .then((res) => {
                setDeleteInfo(`Deletion scheduled for ${new Date(res.scheduledFor).toLocaleString()}`);
                router.replace('/account/cancel-deletion');
              })
              .catch((err: unknown) => {
                if (err instanceof ApiError && err.code === 'OWNS_SHARED_HOUSEHOLD') {
                  setDeleteError(
                    'Transfer ownership of shared households before deleting your account.',
                  );
                  return;
                }
                if (err instanceof ApiError && err.code === 'CONFIRM_HOUSEHOLD_DELETION') {
                  setDeleteError(
                    'Check “Also delete households I own alone” to confirm sole-owned households.',
                  );
                  return;
                }
                setDeleteError(errorText(err, 'Could not schedule deletion.'));
              });
          }}
        >
          Schedule account deletion
        </Button>
      </section>

      <Button
        type="button"
        variant="outline"
        onClick={() =>
          void logout.mutateAsync().then(() => {
            router.push('/login');
          })
        }
      >
        Log out
      </Button>

      {message ? <p className="text-sm text-success">{message}</p> : null}
    </div>
  );
}

function PendingHouseholds({
  households,
}: {
  households: Array<{ id: string; name: string; role: string; deletedAt?: string | null }>;
}) {
  const pending = households.filter((h) => h.deletedAt && h.role === 'OWNER');
  if (!pending.length) return null;

  return (
    <section className="space-y-4 border-t border-border pt-8">
      <h2 className="font-display text-xl">Households pending deletion</h2>
      <p className="text-sm text-muted-foreground">
        Restore within the window if you want to keep the household.
      </p>
      <ul className="space-y-3">
        {pending.map((h) => (
          <PendingHouseholdRow key={h.id} id={h.id} name={h.name} deletedAt={h.deletedAt!} />
        ))}
      </ul>
    </section>
  );
}

function PendingHouseholdRow({
  id,
  name,
  deletedAt,
}: {
  id: string;
  name: string;
  deletedAt: string;
}) {
  const restore = useRestoreHousehold(id);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <div>
        <p className="font-medium">{name}</p>
        <p className="text-muted-foreground">
          Scheduled {new Date(deletedAt).toLocaleString()}
          {done ? ' · Restored' : ''}
        </p>
        {error ? <p className="text-danger">{error}</p> : null}
      </div>
      {!done ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={restore.isPending}
          onClick={() => {
            setError(null);
            restore
              .mutateAsync()
              .then(() => setDone(true))
              .catch((err: unknown) => setError(errorText(err, 'Could not restore.')));
          }}
        >
          Restore
        </Button>
      ) : null}
    </li>
  );
}
