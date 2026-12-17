'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { routes } from '@/config/routes';
import { useCurrentUser } from '../api/me';

const CANCEL_PATH = routes.cancelDeletion;

export function AuthGate({ children }: { children: React.ReactNode }) {
  const { data, isLoading, isError } = useCurrentUser();
  const router = useRouter();
  const pathname = usePathname();

  const pendingDeletion =
    data?.user.status === 'PENDING_DELETION' || Boolean(data?.deletionScheduledFor);

  useEffect(() => {
    if (!isLoading && (isError || !data)) {
      const returnTo = encodeURIComponent(pathname);
      router.replace(`/login?returnTo=${returnTo}`);
      return;
    }
    if (!isLoading && data && pendingDeletion && pathname !== CANCEL_PATH) {
      router.replace(CANCEL_PATH);
    }
  }, [isLoading, isError, data, router, pathname, pendingDeletion]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 text-sm text-muted-foreground">Loading…</div>
    );
  }

  if (!data) return null;

  if (pendingDeletion && pathname !== CANCEL_PATH) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 text-sm text-muted-foreground">
        Redirecting…
      </div>
    );
  }

  return children;
}
