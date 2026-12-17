import Link from 'next/link';
import { Icon } from '@iconify/react';
import { AppShell } from '@/components/layout/app-shell';
import { BrandLogo } from '@/components/layout/brand-logo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const CAPABILITIES = [
  {
    icon: 'solar:bill-list-linear',
    title: 'Expenses & Budgets',
    description:
      'Log daily household spending, set monthly category budgets, and track real-time utilization before overspending.',
  },
  {
    icon: 'solar:bolt-linear',
    title: 'Utility Bills & Meters',
    description:
      'Track electricity, gas, water, and internet bills with due-date alerts, partial payments, and meter readings.',
  },
  {
    icon: 'solar:cart-large-linear',
    title: 'Groceries & Lists',
    description:
      'Maintain shared shopping lists, convert checked items into expenses, and keep pantry essentials organized.',
  },
  {
    icon: 'solar:wrench-linear',
    title: 'Home Maintenance',
    description:
      'Schedule recurring repairs, appliance servicing, and seasonal upkeep with clear ownership and completion logs.',
  },
  {
    icon: 'solar:calendar-linear',
    title: 'Calendar & Reminders',
    description:
      'See every upcoming bill, recurring expense, and maintenance task in one unified household timeline.',
  },
  {
    icon: 'solar:chart-square-linear',
    title: 'Reports & Forecasting',
    description:
      'Review monthly spending breakdowns, category trends, and forward-looking cashflow forecasts.',
  },
];

const ROADMAP_STANDARDS = [
  {
    icon: 'solar:shield-check-linear',
    title: 'Privacy-First Household Isolation',
    description:
      'Strict role-based access and household-scoped data boundaries so every family’s financial records stay private.',
  },
  {
    icon: 'solar:magic-stick-3-linear',
    title: 'Smart Pacing & Nudges',
    description:
      'Proactive alerts for unusual spending velocity, recurring bill detection, and upcoming due dates.',
  },
  {
    icon: 'solar:document-text-linear',
    title: 'Automated Bill & Receipt Capture',
    description:
      'Upcoming OCR receipt scanning and structured bill imports to eliminate manual data entry.',
  },
  {
    icon: 'solar:users-group-rounded-linear',
    title: 'Multi-Household Collaboration',
    description:
      'Seamless switching between primary homes, shared family residences, and rental properties.',
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Create your household',
    description:
      'Set up your home in seconds and invite family members or housemates with clear roles and permissions.',
  },
  {
    step: '02',
    title: 'Log bills, groceries & expenses',
    description:
      'Record daily spending, utility meter readings, and shopping lists in one shared ledger—no spreadsheets needed.',
  },
  {
    step: '03',
    title: 'Stay ahead with budgets & alerts',
    description:
      'Watch monthly category pacing, get due-date reminders, and review clear reports before month-end surprises.',
  },
];

export default function HomePage() {
  return (
    <AppShell>
      <div className="space-y-16 py-8">
        {/* Hero */}
        <section className="flex flex-col justify-center gap-6 pt-4">
          <BrandLogo size="lg" />
          <h1 className="max-w-3xl font-display text-4xl font-semibold leading-tight tracking-tight text-foreground md:text-5xl">
            One calm operating system for your entire household.
          </h1>
          <p className="max-w-2xl text-lg text-muted-foreground">
            GharManager brings together daily expenses, utility bills, monthly budgets, groceries,
            and home maintenance so families can run their home with clarity and zero guesswork.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Button asChild size="lg">
              <Link href="/register">Get started</Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/login">Log in</Link>
            </Button>
          </div>
        </section>

        {/* What this portal does */}
        <section className="space-y-6">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold tracking-tight">
              What this portal does
            </h2>
            <p className="text-sm text-muted-foreground">
              Everything your household needs to stay organized, on budget, and on time.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((item) => (
              <Card key={item.title} className="border-border/80 bg-card/90">
                <CardHeader className="pb-2">
                  <div className="mb-2 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon icon={item.icon} className="h-5 w-5" />
                  </div>
                  <CardTitle className="text-base">{item.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">{item.description}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Standards & Future Roadmap */}
        <section className="space-y-6 border-t border-border pt-12">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold tracking-tight">
              Built on meaningful standards
            </h2>
            <p className="text-sm text-muted-foreground">
              Designed for reliability today and intelligent automation tomorrow.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {ROADMAP_STANDARDS.map((item) => (
              <Card key={item.title} className="border-border/80 bg-card/90">
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-2.5">
                    <Icon icon={item.icon} className="h-5 w-5 text-primary" />
                    <CardTitle className="text-base">{item.title}</CardTitle>
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">{item.description}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section className="space-y-6 border-t border-border pt-12">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold tracking-tight">How it works</h2>
            <p className="text-sm text-muted-foreground">
              Get your household organized in three simple steps.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {HOW_IT_WORKS.map((item) => (
              <Card key={item.step} className="border-border/80 bg-card/90">
                <CardHeader className="pb-2">
                  <span className="font-display text-xs font-semibold uppercase tracking-widest text-primary">
                    Step {item.step}
                  </span>
                  <CardTitle className="text-base">{item.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">{item.description}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="rounded-2xl border border-border bg-card/95 p-8 text-center shadow-sm">
          <div className="mx-auto max-w-xl space-y-4">
            <h2 className="font-display text-2xl font-semibold tracking-tight md:text-3xl">
              Ready to bring calm to your household finances?
            </h2>
            <p className="text-sm text-muted-foreground">
              Start tracking expenses, utility bills, and monthly budgets together in one place.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Button asChild size="lg">
                <Link href="/register">Create free account</Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="/login">Log in</Link>
              </Button>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
