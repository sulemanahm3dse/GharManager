import Link from 'next/link';
import { AppShell } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { APP_NAME } from '@/config/constants';

export default function HomePage() {
  return (
    <AppShell>
      <section className="flex min-h-[70vh] flex-col justify-center gap-6">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">Phase 0 foundation</p>
        <h1 className="max-w-3xl font-display text-5xl leading-tight tracking-tight text-foreground md:text-6xl">
          {APP_NAME}
        </h1>
        <p className="max-w-xl text-lg text-muted-foreground">
          Track spending, bills, and budgets for your household. The engineering foundation is in
          place; identity and finance features come next.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/register">Get started</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/login">Log in</Link>
          </Button>
        </div>
      </section>
    </AppShell>
  );
}
