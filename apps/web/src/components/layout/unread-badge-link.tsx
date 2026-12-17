'use client';

import Link from 'next/link';
import { routes } from '@/config/routes';
import { useUnreadCount } from '@/features/notifications';

const navLinkClass = 'min-h-11 inline-flex items-center text-muted-foreground hover:text-foreground';

export function UnreadBadgeLink() {
  const unread = useUnreadCount();
  const count = unread.data?.count ?? 0;

  return (
    <Link href={routes.notifications} className={navLinkClass}>
      Notifications
      {count > 0 ? (
        <span className="ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-xs text-white">
          {count > 99 ? '99+' : count}
        </span>
      ) : null}
    </Link>
  );
}
