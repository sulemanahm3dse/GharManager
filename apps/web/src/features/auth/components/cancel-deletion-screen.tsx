'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/layout/page-header';
import { errorText } from '@/lib/api/errors';
import { useCurrentUser } from '../api/me';
import { useCancelAccountDeletion } from '@/features/profile/api/account-deletion';

export function CancelDeletionScreen() {
  const { data } = useCurrentUser();
  const cancel = useCancelAccountDeletion();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  if (!data) return null;

  return (
    <div className="mx-auto max-w-lg space-y-8 py-10">
      <PageHeader
        title="Account deletion scheduled"
        description="Your account is in a cooling-off period. Cancel to keep using GharManager."
      />
      {data.deletionScheduledFor ? (
        <p className="text-sm text-muted-foreground">
          Scheduled for {new Date(data.deletionScheduledFor).toLocaleString()}.
        </p>
      ) : null}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <Button
        type="button"
        disabled={cancel.isPending}
        onClick={() => {
          setError(null);
          cancel
            .mutateAsync()
            .then(() => router.replace('/onboarding'))
            .catch((err: unknown) => setError(errorText(err, 'Could not cancel deletion.')));
        }}
      >
        Cancel deletion
      </Button>
    </div>
  );
}
