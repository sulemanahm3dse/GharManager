'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorState } from '@/components/feedback/error-state';
import { useCurrentUser } from '@/features/auth';
import { useAcceptInvite, usePreviewInvite } from '../api/members';

export function InviteLandingScreen({ token }: { token: string }) {
  const preview = usePreviewInvite(token);
  const accept = useAcceptInvite();
  const me = useCurrentUser();
  const router = useRouter();

  if (preview.isError) {
    return <ErrorState title="Invite unavailable" body="This invite is invalid or expired." />;
  }

  if (!preview.data) {
    return <p className="text-sm text-muted-foreground">Loading invite…</p>;
  }

  async function onAccept() {
    const result = await accept.mutateAsync(token);
    router.push(`/h/${result.household.id}/dashboard`);
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <PageHeader
        title={`Join ${preview.data.householdName}`}
        description={`${preview.data.inviterName} invited you as ${preview.data.role}.`}
      />
      {me.data ? (
        <Button type="button" onClick={() => void onAccept()} disabled={accept.isPending}>
          Accept invite
        </Button>
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href={`/login?invite=${encodeURIComponent(token)}`}>Log in to join</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/register?invite=${encodeURIComponent(token)}`}>Create account</Link>
          </Button>
        </div>
      )}
    </div>
  );
}
