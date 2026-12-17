'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { errorText } from '@/lib/api/errors';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from '../api/notifications';
import { notificationHref } from '../lib/notification-link';

export function NotificationsScreen() {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const list = useNotifications({ unread: unreadOnly || undefined });
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const [error, setError] = useState<string | null>(null);

  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="Notifications" description="Alerts and reminders across your households." />
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={unreadOnly ? 'default' : 'outline'}
            onClick={() => setUnreadOnly((v) => !v)}
          >
            {unreadOnly ? 'Unread only' : 'All'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={markAll.isPending}
            onClick={() => {
              setError(null);
              markAll
                .mutateAsync(undefined)
                .catch((err: unknown) => setError(errorText(err, 'Could not mark all read.')));
            }}
          >
            Mark all read
          </Button>
        </div>
      </div>

      <p className="text-sm text-muted-foreground">
        <Link href="/profile" className="underline">
          Notification settings
        </Link>{' '}
        live on your profile.
      </p>

      {error ? <p className="text-sm text-danger">{error}</p> : null}

      {list.isError ? (
        <ErrorState body="Could not load notifications." />
      ) : !list.data ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : rows.length === 0 ? (
        <EmptyState title="You are all caught up" body="No notifications to show." />
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((n) => {
            const href = notificationHref(n);
            const unread = !n.readAt;
            const content = (
              <>
                <p className={unread ? 'font-medium' : 'text-muted-foreground'}>{n.title}</p>
                {n.body ? <p className="text-sm text-muted-foreground">{n.body}</p> : null}
                <p className="text-xs text-muted-foreground">
                  {new Date(n.createdAt).toLocaleString()}
                  {unread ? ' · Unread' : ''}
                </p>
              </>
            );
            return (
              <li key={n.id} className="py-4">
                {href ? (
                  <button
                    type="button"
                    className="w-full text-left hover:bg-muted/40"
                    onClick={() => {
                      if (unread) void markRead.mutateAsync(n.id);
                      window.location.href = href;
                    }}
                  >
                    {content}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="w-full text-left"
                    onClick={() => {
                      if (unread) void markRead.mutateAsync(n.id);
                    }}
                  >
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {list.hasNextPage ? (
        <Button
          type="button"
          variant="ghost"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          Load more
        </Button>
      ) : null}
    </div>
  );
}
