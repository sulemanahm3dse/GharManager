'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { BrandLogo } from '@/components/layout/brand-logo';
import { routes } from '@/config/routes';
import { OfflineBanner } from '@/components/feedback/offline-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { useUnreadCount } from '@/features/notifications';
import { useLogout } from '@/features/auth';
import { useHousehold, useHouseholds } from '@/features/households/api/households';

type Props = {
  children: React.ReactNode;
  householdId?: string;
  authenticated?: boolean;
};

type NavItem = { href: string; label: string; icon?: React.ReactNode };

function householdNav(householdId: string): { primary: NavItem[]; more: NavItem[] } {
  return {
    primary: [
      { href: routes.dashboard(householdId), label: 'Home', icon: <Icon icon="solar:home-2-linear" className="h-4 w-4" /> },
      { href: routes.expenses(householdId), label: 'Expenses', icon: <Icon icon="solar:bill-list-linear" className="h-4 w-4" /> },
      { href: routes.utilities(householdId), label: 'Bills', icon: <Icon icon="solar:bolt-linear" className="h-4 w-4" /> },
      { href: routes.budget(householdId), label: 'Budget', icon: <Icon icon="solar:wallet-linear" className="h-4 w-4" /> },
    ],
    more: [
      { href: routes.groceries(householdId), label: 'Groceries', icon: <Icon icon="solar:cart-large-linear" className="h-4 w-4" /> },
      { href: routes.maintenance(householdId), label: 'Maintenance', icon: <Icon icon="solar:wrench-linear" className="h-4 w-4" /> },
      { href: routes.calendar(householdId), label: 'Calendar', icon: <Icon icon="solar:calendar-linear" className="h-4 w-4" /> },
      { href: routes.reports(householdId), label: 'Reports', icon: <Icon icon="solar:chart-square-linear" className="h-4 w-4" /> },
      { href: routes.recurring(householdId), label: 'Recurring', icon: <Icon icon="solar:repeat-linear" className="h-4 w-4" /> },
      { href: routes.members(householdId), label: 'Members', icon: <Icon icon="solar:users-group-rounded-linear" className="h-4 w-4" /> },
      { href: routes.settings(householdId), label: 'Settings', icon: <Icon icon="solar:settings-linear" className="h-4 w-4" /> },
      { href: routes.profile, label: 'Profile', icon: <Icon icon="solar:user-circle-linear" className="h-4 w-4" /> },
    ],
  };
}

function isActive(pathname: string, href: string) {
  if (href === routes.profile || href === routes.notifications) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function HouseholdSwitcher({ householdId, pathname }: { householdId: string; pathname: string }) {
  const { data: hh } = useHousehold(householdId);
  const list = useHouseholds();
  const households = list.data?.data ?? [];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="w-full justify-between gap-2 font-normal md:w-auto">
          <span className="truncate">{hh?.name ?? 'Household'}</span>
          <Icon icon="solar:alt-arrow-down-linear" className="h-4 w-4 shrink-0 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-56">
        <DropdownMenuLabel>Switch household</DropdownMenuLabel>
        {households.map((item) => (
          <DropdownMenuItem key={item.id} asChild>
            <Link
              href={pathname.replace(`/h/${householdId}`, `/h/${item.id}`)}
              className={cn(item.id === householdId && 'font-medium')}
            >
              {item.name}
              <span className="ms-auto text-xs text-muted-foreground">{item.role}</span>
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={routes.onboarding}>Create household</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UnreadBell() {
  const unread = useUnreadCount();
  const count = unread.data?.count ?? 0;
  return (
    <Button asChild variant="ghost" size="icon" aria-label="Notifications">
      <Link href={routes.notifications} className="relative">
        <Icon icon="solar:bell-linear" className="h-5 w-5" />
        {count > 0 ? (
          <Badge
            variant="danger"
            className="absolute -end-1 -top-1 h-5 min-w-5 justify-center px-1 text-[10px]"
          >
            {count > 99 ? '99+' : count}
          </Badge>
        ) : null}
      </Link>
    </Button>
  );
}

function NavLink({
  item,
  pathname,
  onClick,
}: {
  item: NavItem;
  pathname: string;
  onClick?: () => void;
}) {
  const active = isActive(pathname, item.href);
  return (
    <Link
      href={item.href}
      onClick={onClick}
      className={cn(
        'flex min-h-11 items-center gap-2 rounded-md px-3 text-sm transition-colors',
        active
          ? 'bg-primary/10 font-medium text-primary'
          : 'text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
    >
      {item.icon}
      {item.label}
    </Link>
  );
}

export function AppShell({ children, householdId, authenticated = false }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const logout = useLogout();
  const [moreOpen, setMoreOpen] = useState(false);
  const { data: households } = useHouseholds();
  const activeHouseholdId = householdId ?? (authenticated ? households?.data?.[0]?.id : undefined);
  const nav = activeHouseholdId ? householdNav(activeHouseholdId) : null;
  const allNav = nav ? [...nav.primary, ...nav.more] : [];

  return (
    <div className="min-h-screen md:flex">
      <OfflineBanner />
      {activeHouseholdId && nav ? (
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-e border-border bg-card/80 p-4 md:flex">
          <Link href={routes.dashboard(activeHouseholdId)}>
            <BrandLogo />
          </Link>
          <div className="mt-4">
            <HouseholdSwitcher householdId={householdId} pathname={pathname} />
          </div>
          <nav className="mt-6 flex flex-1 flex-col gap-1 overflow-y-auto">
            {allNav.map((item) => (
              <NavLink key={item.href} item={item} pathname={pathname} />
            ))}
          </nav>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-3">
            <UnreadBell />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5 text-muted-foreground hover:text-foreground"
              disabled={logout.isPending}
              onClick={async () => {
                await logout.mutateAsync();
                router.push('/login');
              }}
            >
              <Icon icon="solar:logout-2-linear" className="h-4 w-4" />
              <span>Log out</span>
            </Button>
          </div>
        </aside>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 border-b border-border/80 bg-background/90 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
            {householdId && nav ? (
              <>
                <div className="flex min-w-0 flex-1 items-center gap-3 md:hidden">
                  <Link href={routes.dashboard(activeHouseholdId)}>
                    <BrandLogo size="sm" />
                  </Link>
                  <HouseholdSwitcher householdId={activeHouseholdId} pathname={pathname} />
                </div>
                <div className="hidden md:block" />
                <div className="flex items-center gap-1 md:hidden">
                  <UnreadBell />
                </div>
              </>
            ) : (
              <>
                <Link href="/">
                  <BrandLogo size="md" />
                </Link>
                <nav className="flex items-center gap-2">
                  {authenticated ? (
                    <>
                      <Button asChild variant="ghost">
                        <Link href={routes.profile}>Profile</Link>
                      </Button>
                      <UnreadBell />
                    </>
                  ) : (
                    <>
                      <Button asChild variant="ghost">
                        <Link href={routes.login}>Log in</Link>
                      </Button>
                      <Button asChild>
                        <Link href={routes.register}>Create account</Link>
                      </Button>
                    </>
                  )}
                </nav>
              </>
            )}
          </div>
        </header>

        <main
          className={cn(
            'mx-auto w-full max-w-5xl flex-1 px-4 py-6',
            householdId && 'pb-24 md:pb-8',
          )}
        >
          {children}
        </main>
      </div>

      {householdId &&
      (pathname.endsWith('/dashboard') || pathname.endsWith('/expenses')) ? (
        <Button
          asChild
          size="lg"
          className="fixed bottom-20 end-4 z-30 rounded-full shadow-lg md:hidden"
        >
          <Link href={routes.newExpense(householdId)}>
            <Icon icon="solar:add-circle-linear" className="h-5 w-5" />
            Add
          </Link>
        </Button>
      ) : null}

      {householdId && nav ? (
        <>
          <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur md:hidden">
            <div className="grid grid-cols-5">
              {nav.primary.map((item) => {
                const active = isActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      'flex min-h-14 flex-col items-center justify-center gap-1 text-[11px]',
                      active ? 'text-primary' : 'text-muted-foreground',
                    )}
                  >
                    {item.icon}
                    {item.label}
                  </Link>
                );
              })}
              <button
                type="button"
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-1 text-[11px]',
                  moreOpen ? 'text-primary' : 'text-muted-foreground',
                )}
                onClick={() => setMoreOpen(true)}
              >
                <Icon icon="solar:menu-dots-linear" className="h-4 w-4" />
                More
              </button>
            </div>
          </nav>
          <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
            <SheetContent side="bottom" className="rounded-t-xl">
              <SheetHeader>
                <SheetTitle>More</SheetTitle>
              </SheetHeader>
              <nav className="mt-4 grid gap-1">
                {nav.more.map((item) => (
                  <NavLink
                    key={item.href}
                    item={item}
                    pathname={pathname}
                    onClick={() => setMoreOpen(false)}
                  />
                ))}
              </nav>
            </SheetContent>
          </Sheet>
        </>
      ) : null}
    </div>
  );
}
