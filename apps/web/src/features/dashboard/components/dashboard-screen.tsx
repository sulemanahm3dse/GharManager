'use client';

import Link from 'next/link';
import { can, compareMoney } from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { StatusBadge } from '@/components/feedback/status-badge';
import { UtilizationBar, budgetStatusText } from '@/components/feedback/utilization-bar';
import { PageHeader } from '@/components/layout/page-header';
import { routes } from '@/config/routes';
import { formatDateDisplay, formatMonthDisplay } from '@/lib/format/date';
import { formatMoneyDisplay } from '@/lib/format/money';
import { useHousehold } from '@/features/households/api/households';
import { OccurrenceList } from '@/features/recurring/components/occurrence-list';
import { SuggestionsPanel } from '@/features/suggestions/components/suggestions-panel';
import { type DashboardWidgets, useDashboard } from '../api/dashboard';

type Props = {
  householdId: string;
};

function WidgetError() {
  return <p className="text-sm text-muted-foreground">This section could not load right now.</p>;
}

function SectionHeading({ title, href, linkLabel }: { title: string; href?: string; linkLabel?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="font-display text-xl">{title}</h2>
      {href && linkLabel ? (
        <Link href={href} className="min-h-11 inline-flex items-center text-sm text-muted-foreground hover:text-foreground">
          {linkLabel}
        </Link>
      ) : null}
    </div>
  );
}

function ThisMonth({
  householdId,
  widgets,
  canManageBudget,
}: {
  householdId: string;
  widgets: DashboardWidgets;
  canManageBudget: boolean;
}) {
  const spent = widgets.spentThisMonth;
  const mom = widgets.monthOverMonth;
  const budget = widgets.budget;
  const attention = widgets.attention?.status === 'ok' ? widgets.attention.data.items : [];
  const categoryAlerts = attention.filter((i) => i.type === 'BUDGET_CATEGORY');
  const billAlerts = attention.filter(
    (i) => i.type === 'OVERDUE_BILL' || i.type === 'UNUSUALLY_HIGH_BILL',
  );

  return (
    <section className="grid gap-4 md:grid-cols-2">
      {spent?.status === 'ok' ? (
        <Card>
          <CardHeader>
            <CardDescription>Spent in {formatMonthDisplay(spent.data.month)}</CardDescription>
            <CardTitle className="font-display text-4xl">{formatMoneyDisplay(spent.data.total)}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              {spent.data.count} {spent.data.count === 1 ? 'expense' : 'expenses'}
              {mom?.status === 'ok' && mom.data.changePct !== null
                ? ` · ${mom.data.changePct > 0 ? '+' : ''}${mom.data.changePct}% vs same point last month`
                : ''}
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="pt-5">
            <WidgetError />
          </CardContent>
        </Card>
      )}

      {budget?.status === 'ok' ? (
        budget.data.exists ? (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base">Budget</CardTitle>
              <StatusBadge status={budget.data.status} />
            </CardHeader>
            <CardContent className="space-y-2">
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <span>
                {formatMoneyDisplay(budget.data.spentTotal)} of {formatMoneyDisplay(budget.data.totalAmount)}{' '}
                budget
              </span>
              <span className="text-muted-foreground">
                {budget.data.utilizationPct !== null ? `${budget.data.utilizationPct}%` : budgetStatusText(budget.data.status)}
              </span>
            </div>
            <UtilizationBar
              pct={budget.data.utilizationPct}
              status={budget.data.status}
              label="Monthly budget used"
            />
            <p className="text-sm text-muted-foreground">
              {compareMoney(budget.data.remaining, '0') >= 0
                ? `${formatMoneyDisplay(budget.data.remaining)} left`
                : `${formatMoneyDisplay(budget.data.remaining.replace(/^-/, ''))} over budget`}
              {' · '}
              <Link href={routes.budget(householdId)} className="underline">
                View budget
              </Link>
            </p>
            {categoryAlerts.length ? (
              <ul className="space-y-2 text-sm">
                {categoryAlerts.map((a) => (
                  <li key={a.categoryId ?? 'total'} className="flex flex-wrap items-center gap-2">
                    <span>{a.name}</span>
                    {typeof a.status === 'string' ? <StatusBadge status={a.status} /> : null}
                    <span className="text-muted-foreground">
                      {a.spent && a.limit
                        ? `${formatMoneyDisplay(a.spent)} of ${formatMoneyDisplay(a.limit)}`
                        : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Budget</CardTitle>
              <CardDescription>No budget for this month.</CardDescription>
            </CardHeader>
            {canManageBudget ? (
              <CardContent>
                <Button asChild variant="outline" size="sm">
                  <Link href={routes.budget(householdId)}>Set one</Link>
                </Button>
              </CardContent>
            ) : null}
          </Card>
        )
      ) : budget ? (
        <Card>
          <CardContent className="pt-5">
            <WidgetError />
          </CardContent>
        </Card>
      ) : null}

      {billAlerts.length ? (
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Needs attention</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {billAlerts.map((a) => (
                <li
                  key={`${a.type}-${a.billId ?? a.name}`}
                  className="flex flex-wrap items-center gap-2"
                >
                  <StatusBadge status={a.type === 'OVERDUE_BILL' ? 'OVERDUE' : 'HIGH'} />
                  <span>{a.name}</span>
                  {a.outstanding ? (
                    <span className="text-muted-foreground">{formatMoneyDisplay(a.outstanding)}</span>
                  ) : null}
                  {a.dueDate ? (
                    <span className="text-muted-foreground">due {formatDateDisplay(a.dueDate)}</span>
                  ) : null}
                  {a.billId ? (
                    <Button asChild variant="link" size="sm">
                      <Link href={routes.utilityBill(householdId, a.billId)}>Open</Link>
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </section>
  );
}

export function DashboardScreen({ householdId }: Props) {
  const { data: hh } = useHousehold(householdId);
  const dashboard = useDashboard(householdId);

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <PageHeader title="Dashboard" description={hh ? hh.name : undefined} />
      <Button asChild>
        <Link href={routes.newExpense(householdId)}>Add expense</Link>
      </Button>
    </div>
  );

  if (dashboard.isError) {
    return (
      <div>
        {header}
        <ErrorState body="Could not load the dashboard. Check your connection and try again." />
      </div>
    );
  }
  if (!dashboard.data) {
    return (
      <div>
        {header}
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      </div>
    );
  }

  const { widgets, today } = dashboard.data;
  const needs = widgets.needsConfirmation;
  const breakdown = widgets.categoryBreakdown;
  const recent = widgets.recentTransactions;
  const canManageBudget = hh ? can(hh.role, 'budgets.manage') : false;

  return (
    <div className="space-y-10">
      {header}

      <ThisMonth householdId={householdId} widgets={widgets} canManageBudget={canManageBudget} />

      <SuggestionsPanel householdId={householdId} />

      {widgets.unreadNotifications ? (
        <section className="space-y-2 border-t border-border pt-8">
          <SectionHeading title="Notifications" href={routes.notifications} linkLabel="Inbox" />
          {widgets.unreadNotifications.status === 'error' ? (
            <WidgetError />
          ) : widgets.unreadNotifications.data.count > 0 ? (
            <p className="text-sm">
              {widgets.unreadNotifications.data.count} unread.{' '}
              <Link href={routes.notifications} className="underline">
                Open inbox
              </Link>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">No unread notifications.</p>
          )}
        </section>
      ) : null}

      {widgets.upcomingBills || widgets.outstandingTotal ? (
        <section className="space-y-3 border-t border-border pt-8">
          <SectionHeading
            title="Bills"
            href={routes.utilities(householdId)}
            linkLabel="All utilities"
          />
          {widgets.outstandingTotal?.status === 'ok' ? (
            <p className="text-sm text-muted-foreground">
              Outstanding total{' '}
              <span className="font-medium text-foreground">
                {formatMoneyDisplay(widgets.outstandingTotal.data.total)}
              </span>
              {widgets.outstandingTotal.data.billCount
                ? ` across ${widgets.outstandingTotal.data.billCount} open ${
                    widgets.outstandingTotal.data.billCount === 1 ? 'bill' : 'bills'
                  }`
                : ''}
            </p>
          ) : widgets.outstandingTotal?.status === 'error' ? (
            <WidgetError />
          ) : null}

          {widgets.upcomingBills?.status === 'error' ? (
            <WidgetError />
          ) : widgets.upcomingBills?.status === 'ok' ? (
            widgets.upcomingBills.data.items.length ? (
              <div>
                {widgets.upcomingBills.data.items.map((bill) => (
                  <div
                    key={bill.id}
                    className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3"
                  >
                    <div>
                      <p className="font-medium">
                        {bill.account.nickname}
                        {bill.isOverdue ? (
                          <span className="ml-2 text-sm font-normal text-danger">Overdue</span>
                        ) : null}
                        {bill.isUnusuallyHigh ? (
                          <span className="ml-2 text-sm font-normal text-warning">High</span>
                        ) : null}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        Due {formatDateDisplay(bill.dueDate)} · outstanding{' '}
                        {formatMoneyDisplay(bill.outstanding)}
                      </p>
                    </div>
                    <Button asChild size="sm" variant="outline">
                      <Link href={routes.utilityBill(householdId, bill.id)}>Pay</Link>
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                No bills overdue or due in the next two weeks.{' '}
                <Link href={routes.newUtilityBill(householdId)} className="underline">
                  Add a bill
                </Link>
              </p>
            )
          ) : null}
        </section>
      ) : null}

      {widgets.groceries ? (
        <section className="space-y-3 border-t border-border pt-8">
          <SectionHeading
            title="Groceries"
            href={routes.groceries(householdId)}
            linkLabel="Shopping lists"
          />
          {widgets.groceries.status === 'error' ? (
            <WidgetError />
          ) : (
            <div className="space-y-1 text-sm">
              <p>
                {widgets.groceries.data.openListCount} open list
                {widgets.groceries.data.openListCount === 1 ? '' : 's'} ·{' '}
                {widgets.groceries.data.itemsRemaining} items left
              </p>
              <p className="text-muted-foreground">
                This month: {widgets.groceries.data.tripCountThisMonth} trip
                {widgets.groceries.data.tripCountThisMonth === 1 ? '' : 's'} ·{' '}
                {formatMoneyDisplay(widgets.groceries.data.tripTotalThisMonth)}
              </p>
            </div>
          )}
        </section>
      ) : null}

      {widgets.maintenance ? (
        <section className="space-y-3 border-t border-border pt-8">
          <SectionHeading
            title="Maintenance"
            href={routes.maintenance(householdId)}
            linkLabel="All tasks"
          />
          {widgets.maintenance.status === 'error' ? (
            <WidgetError />
          ) : widgets.maintenance.data.data.length ? (
            <div>
              {widgets.maintenance.data.data.map((t) => (
                <Link
                  key={t.id}
                  href={routes.maintenanceTask(householdId, t.id)}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 hover:bg-muted/40"
                >
                  <div>
                    <p className="font-medium">
                      {t.title}
                      {t.isOverdue ? (
                        <span className="ml-2 text-sm font-normal text-danger">Overdue</span>
                      ) : null}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {t.category} · Due {formatDateDisplay(t.dueDate)}
                    </p>
                  </div>
                  {t.estimatedCost ? (
                    <p className="text-sm">{formatMoneyDisplay(t.estimatedCost)}</p>
                  ) : null}
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nothing overdue or due in the next two weeks.
            </p>
          )}
        </section>
      ) : null}

      {widgets.upcomingReminders ? (
        <section className="space-y-3 border-t border-border pt-8">
          <SectionHeading
            title="Coming up"
            href={routes.calendar(householdId)}
            linkLabel="Calendar"
          />
          {widgets.upcomingReminders.status === 'error' ? (
            <WidgetError />
          ) : widgets.upcomingReminders.data.data.length ? (
            <ul className="space-y-2">
              {widgets.upcomingReminders.data.data.slice(0, 8).map((e) => (
                <li
                  key={`${e.type}-${e.entityId}-${e.date}`}
                  className="flex justify-between gap-2 border-b border-border py-2 text-sm"
                >
                  <span>
                    {e.title}
                    {e.isOverdue ? (
                      <span className="ml-2 text-danger">Overdue</span>
                    ) : null}
                  </span>
                  <span className="text-muted-foreground">{formatDateDisplay(e.date)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nothing scheduled in the next week.</p>
          )}
        </section>
      ) : null}

      {needs ? (
        <section className="space-y-3 border-t border-border pt-8">
          <SectionHeading
            title="Needs confirmation"
            href={routes.recurring(householdId)}
            linkLabel="Recurring expenses"
          />
          {needs.status === 'error' ? (
            <WidgetError />
          ) : needs.data.items.length ? (
            <>
              <OccurrenceList householdId={householdId} occurrences={needs.data.items} today={today} />
              {needs.data.count > needs.data.items.length ? (
                <p className="text-sm text-muted-foreground">
                  {needs.data.count - needs.data.items.length} more through{' '}
                  {formatDateDisplay(needs.data.until)}.{' '}
                  <Link href={routes.recurring(householdId)} className="underline">
                    See all
                  </Link>
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Nothing waiting for confirmation.</p>
          )}
        </section>
      ) : null}

      {breakdown ? (
        <section className="space-y-3 border-t border-border pt-8">
          <SectionHeading title="By category" />
          {breakdown.status === 'error' ? (
            <WidgetError />
          ) : breakdown.data.groups.length ? (
            <div className="max-w-xl space-y-3">
              {breakdown.data.groups.map((g) => (
                <div key={g.categoryId ?? 'other'} className="space-y-1">
                  <div className="flex justify-between gap-2 text-sm">
                    <span>{g.name}</span>
                    <span className="text-muted-foreground">
                      {formatMoneyDisplay(g.amount)} · {g.percentage}%
                    </span>
                  </div>
                  <UtilizationBar pct={g.percentage} status="OK" label={`${g.name} share of spending`} />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No spending recorded this month yet.</p>
          )}
        </section>
      ) : null}

      {recent ? (
        <section className="space-y-3 border-t border-border pt-8">
          <SectionHeading title="Recent expenses" href={routes.expenses(householdId)} linkLabel="All expenses" />
          {recent.status === 'error' ? (
            <WidgetError />
          ) : recent.data.items.length ? (
            <div>
              {recent.data.items.map((e) => (
                <Link
                  key={e.id}
                  href={routes.expense(householdId, e.id)}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 hover:bg-muted/40"
                >
                  <div>
                    <p className="font-medium">
                      {e.category.name}
                      {e.description ? (
                        <span className="font-normal text-muted-foreground"> · {e.description}</span>
                      ) : null}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {formatDateDisplay(e.expenseDate)}
                      {e.paidBy ? ` · ${e.paidBy.displayName}` : ''}
                    </p>
                  </div>
                  <p className="font-medium">{formatMoneyDisplay(e.amount)}</p>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No expenses yet"
              body="Record your first expense and it will show up here."
              action={
                <Button asChild>
                  <Link href={routes.newExpense(householdId)}>Add expense</Link>
                </Button>
              }
            />
          )}
        </section>
      ) : null}
    </div>
  );
}
