import Link from 'next/link';
import { APP_NAME } from '@/config/constants';
import { OfflineBanner } from '@/components/feedback/offline-banner';
import { UnreadBadgeLink } from '@/components/layout/unread-badge-link';

type Props = {
  children: React.ReactNode;
  householdId?: string;
  /** Authenticated pages outside a household (profile, notifications). */
  authenticated?: boolean;
};

const navLinkClass = 'min-h-11 inline-flex items-center text-muted-foreground hover:text-foreground';

function householdNav(householdId: string) {
  return [
    { href: `/h/${householdId}/dashboard`, label: 'Dashboard' },
    { href: `/h/${householdId}/expenses`, label: 'Expenses' },
    { href: `/h/${householdId}/utilities`, label: 'Utilities' },
    { href: `/h/${householdId}/groceries`, label: 'Groceries' },
    { href: `/h/${householdId}/maintenance`, label: 'Maintenance' },
    { href: `/h/${householdId}/calendar`, label: 'Calendar' },
    { href: `/h/${householdId}/reports`, label: 'Reports' },

    { href: `/h/${householdId}/budget`, label: 'Budget' },
    { href: `/h/${householdId}/recurring`, label: 'Recurring' },
    { href: `/h/${householdId}/members`, label: 'Members' },
    { href: `/h/${householdId}/settings`, label: 'Settings' },
    { href: '/profile', label: 'Profile' },
  ];
}

export function AppShell({ children, householdId, authenticated = false }: Props) {
  return (
    <div className="min-h-screen">
      <OfflineBanner />
      <header className="border-b border-border/80 bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4">
          <Link href="/" className="font-display text-2xl tracking-tight text-primary">
            {APP_NAME}
          </Link>
          <nav className="flex flex-wrap items-center gap-x-3 text-sm">
            {householdId ? (
              <>
                {householdNav(householdId).map((item) => (
                  <Link key={item.href} href={item.href} className={navLinkClass}>
                    {item.label}
                  </Link>
                ))}
                <UnreadBadgeLink />
              </>
            ) : authenticated ? (
              <>
                <Link href="/profile" className={navLinkClass}>
                  Profile
                </Link>
                <UnreadBadgeLink />
              </>
            ) : (
              <>
                <Link href="/login" className={navLinkClass}>
                  Log in
                </Link>
                <Link
                  href="/register"
                  className="min-h-11 inline-flex items-center rounded-md bg-primary px-3 text-primary-foreground"
                >
                  Create account
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
    </div>
  );
}
