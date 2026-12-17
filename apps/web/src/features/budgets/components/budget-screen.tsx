'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  type YearMonth,
  addMoney,
  addMonths,
  can,
  compareMoney,
  isMoneyString,
  isYearMonth,
  normalizeMoney,
  todayInTimezone,
  yearMonthOf,
} from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MonthPicker } from '@/components/forms/month-picker';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { StatusBadge } from '@/components/feedback/status-badge';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { UtilizationBar, budgetStatusText } from '@/components/feedback/utilization-bar';
import { MoneyInput } from '@/components/forms/money-input';
import { routes } from '@/config/routes';
import { errorText } from '@/lib/api/errors';
import { formatMonthDisplay } from '@/lib/format/date';
import { formatMoneyDisplay } from '@/lib/format/money';
import { useHousehold } from '@/features/households/api/households';
import { useCategories } from '@/features/catalog/api/catalog';
import {
  type BudgetView,
  useBudget,
  useBudgetHistory,
  useCopyBudgetFromPrevious,
  useUpsertBudget,
} from '../api/budgets';

function BudgetForm({
  householdId,
  month,
  budget,
  onDone,
}: {
  householdId: string;
  month: string;
  budget: BudgetView | null;
  onDone: () => void;
}) {
  const categories = useCategories(householdId);
  const upsert = useUpsertBudget(householdId, month);
  const [total, setTotal] = useState(budget?.totalAmount ?? '');
  const [limits, setLimits] = useState<Record<string, string>>(() =>
    Object.fromEntries((budget?.categories ?? []).map((c) => [c.categoryId, c.limit])),
  );
  const [rollover, setRollover] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      (budget?.categories ?? []).map((c) => [c.categoryId, c.rolloverEnabled]),
    ),
  );
  const [error, setError] = useState<string | null>(null);

  const active = (categories.data?.data ?? []).filter((c) => c.isActive && !c.archived);
  const filledLimits = active
    .map((c) => ({
      categoryId: c.id,
      limitAmount: limits[c.id] ?? '',
      rolloverEnabled: Boolean(rollover[c.id]),
    }))
    .filter((l) => l.limitAmount !== '');
  const allocated = filledLimits.reduce<string>(
    (sum, l) => (isMoneyString(l.limitAmount) ? addMoney(sum, l.limitAmount) : sum),
    '0.00',
  );
  const overAllocated = isMoneyString(total) && compareMoney(allocated, total) > 0;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!isMoneyString(total)) {
      setError('Enter a total budget.');
      return;
    }
    if (filledLimits.some((l) => !isMoneyString(l.limitAmount))) {
      setError('Check the category limits.');
      return;
    }
    try {
      await upsert.mutateAsync({
        totalAmount: total,
        categories: filledLimits.map((l) => ({
          categoryId: l.categoryId,
          limitAmount: l.limitAmount,
          rolloverEnabled: l.rolloverEnabled,
        })),
        ...(budget ? { updatedAt: budget.updatedAt } : {}),
      });
      onDone();
    } catch (err) {
      setError(errorText(err, 'Could not save budget.'));
    }
  }

  return (
    <form className="max-w-xl space-y-6" onSubmit={onSubmit}>
      <label className="block space-y-2 text-sm">
        <span>Total for {formatMonthDisplay(month)} (PKR)</span>
        <MoneyInput value={total} onChange={setTotal} placeholder="0.00" />
      </label>
      <div className="space-y-3">
        <div>
          <h3 className="text-sm font-medium">Category limits</h3>
          <p className="text-sm text-muted-foreground">
            Optional. Leave blank for categories without a limit. Rollover carries unused limit into
            next month (non-cumulative).
          </p>
        </div>
        {active.map((c) => {
          const hasLimit = (limits[c.id] ?? '') !== '';
          return (
            <div key={c.id} className="space-y-2 border-b border-border pb-3">
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>{c.name}</span>
                <MoneyInput
                  className="max-w-40"
                  value={limits[c.id] ?? ''}
                  onChange={(v) => {
                    setLimits((prev) => ({ ...prev, [c.id]: v }));
                    if (!v) setRollover((prev) => ({ ...prev, [c.id]: false }));
                  }}
                  placeholder="No limit"
                />
              </label>
              {hasLimit ? (
                <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                  <Label htmlFor={`rollover-${c.id}`} className="font-normal">
                    Roll unused into next month
                  </Label>
                  <Switch
                    id={`rollover-${c.id}`}
                    checked={Boolean(rollover[c.id])}
                    onCheckedChange={(on) =>
                      setRollover((prev) => ({ ...prev, [c.id]: on }))
                    }
                  />
                </div>
              ) : null}
            </div>
          );
        })}
        <p className={overAllocated ? 'text-sm text-danger' : 'text-sm text-muted-foreground'}>
          Allocated {formatMoneyDisplay(normalizeMoney(allocated))}
          {isMoneyString(total) ? ` of ${formatMoneyDisplay(normalizeMoney(total))}` : ''}
        </p>
      </div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={upsert.isPending || overAllocated}>
          Save budget
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function BudgetSummary({ budget }: { budget: BudgetView }) {
  const headlineTotal = budget.effectiveTotal ?? budget.totalAmount;
  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-display text-3xl">
            {formatMoneyDisplay(budget.spentTotal)}
            <span className="text-base text-muted-foreground">
              {' '}
              of {formatMoneyDisplay(headlineTotal)}
            </span>
          </p>
          <StatusBadge status={budget.status} />
        </div>
        <UtilizationBar pct={budget.utilizationPct} status={budget.status} label="Total budget used" />
        <p className="text-sm text-muted-foreground">
          {compareMoney(budget.remaining, '0') >= 0
            ? `${formatMoneyDisplay(budget.remaining)} left`
            : `${formatMoneyDisplay(budget.remaining.replace(/^-/, ''))} over`}
          {compareMoney(headlineTotal, budget.totalAmount) !== 0
            ? ` · base plan ${formatMoneyDisplay(budget.totalAmount)} plus carry-in`
            : ''}
        </p>
      </section>

      {budget.categories.length ? (
        <section className="space-y-4">
          <h2 className="font-display text-xl">By category</h2>
          {budget.categories.map((c) => {
            const effective = c.effectiveLimit ?? c.limit;
            const hasCarry = compareMoney(c.carryIn ?? '0', '0') > 0;
            return (
              <div key={c.categoryId} className="space-y-2 border-b border-border pb-3">
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <span className="font-medium">
                    {c.name}
                    {c.archived ? <span className="text-muted-foreground"> (archived)</span> : null}
                    {c.rolloverEnabled ? (
                      <span className="ms-2 text-xs font-normal text-muted-foreground">Rollover</span>
                    ) : null}
                    <StatusBadge status={c.status} className="ms-2 align-middle" />
                  </span>
                  <span className="text-muted-foreground">
                    {formatMoneyDisplay(c.spent)} of {formatMoneyDisplay(effective)}
                  </span>
                </div>
                {hasCarry ? (
                  <p className="text-xs text-muted-foreground">
                    Base {formatMoneyDisplay(c.limit)} + carry-in {formatMoneyDisplay(c.carryIn)}
                  </p>
                ) : null}
                <UtilizationBar pct={c.utilizationPct} status={c.status} label={`${c.name} budget used`} />
              </div>
            );
          })}
          {compareMoney(budget.noLimitSpent, '0') > 0 ? (
            <p className="text-sm text-muted-foreground">
              {formatMoneyDisplay(budget.noLimitSpent)} spent in categories without a limit.
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

export function BudgetScreen({ householdId }: { householdId: string }) {
  const { data: hh } = useHousehold(householdId);
  const currentMonth = yearMonthOf(todayInTimezone(new Date(), hh?.timezone));
  const [month, setMonth] = useState<YearMonth>(currentMonth);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const budget = useBudget(householdId, month);
  const history = useBudgetHistory(householdId, 12);
  const copy = useCopyBudgetFromPrevious(householdId, month);

  if (!hh) return <p className="text-sm text-muted-foreground">Loading…</p>;

  const canManage = can(hh.role, 'budgets.manage');
  const editable = month >= currentMonth && month <= addMonths(currentMonth, 12);

  function changeMonth(next: string) {
    if (!isYearMonth(next)) return;
    setMonth(next);
    setEditing(false);
    setMessage(null);
    setCopyError(null);
  }

  return (
    <div className="space-y-8">
      <PageHeader title="Budget" description="How this month's spending compares with the plan." />

      <div className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          aria-label="Previous month"
          onClick={() => changeMonth(addMonths(month, -1))}
        >
          ←
        </Button>
        <MonthPicker
          aria-label="Month"
          className="w-44"
          value={month}
          onChange={changeMonth}
        />
        <Button
          type="button"
          variant="ghost"
          aria-label="Next month"
          onClick={() => changeMonth(addMonths(month, 1))}
        >
          →
        </Button>
      </div>

      {budget.isError ? (
        <ErrorState body="Could not load the budget." />
      ) : budget.data === undefined ? (
        <p className="text-sm text-muted-foreground">Loading budget…</p>
      ) : editing ? (
        <BudgetForm
          householdId={householdId}
          month={month}
          budget={budget.data}
          onDone={() => setEditing(false)}
        />
      ) : (
        <>
          {budget.data ? (
            <BudgetSummary budget={budget.data} />
          ) : (
            <EmptyState
              title={`No budget for ${formatMonthDisplay(month)}`}
              body={
                canManage && editable
                  ? 'Set a total and optional category limits, or copy last month’s plan.'
                  : 'An admin can set a budget for this month.'
              }
            />
          )}

          {canManage && editable ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => setEditing(true)}>
                {budget.data ? 'Edit budget' : 'Set budget'}
              </Button>
              {!budget.data ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={copy.isPending}
                  onClick={() => {
                    setCopyError(null);
                    copy
                      .mutateAsync()
                      .then((res) =>
                        setMessage(`Copied from ${formatMonthDisplay(res.copiedFrom)}`),
                      )
                      .catch((err: unknown) =>
                        setCopyError(errorText(err, 'Could not copy last month’s budget.')),
                      );
                  }}
                >
                  Copy from previous month
                </Button>
              ) : null}
            </div>
          ) : null}
          {message ? <p className="text-sm text-success">{message}</p> : null}
          {copyError ? <p className="text-sm text-danger">{copyError}</p> : null}
        </>
      )}

      <section className="space-y-3 border-t border-border pt-8">
        <h2 className="font-display text-xl">History</h2>
        <p className="text-sm text-muted-foreground">Budget versus actual for the last 12 months.</p>
        {history.isError ? (
          <ErrorState body="Could not load budget history." />
        ) : history.isLoading || !history.data ? (
          <p className="text-sm text-muted-foreground">Loading history…</p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {history.data.data.map((row) => (
              <li key={row.month} className="flex flex-wrap justify-between gap-2 py-2">
                <button
                  type="button"
                  className="text-left font-medium underline-offset-2 hover:underline"
                  onClick={() => changeMonth(row.month)}
                >
                  {formatMonthDisplay(row.month as YearMonth)}
                </button>
                <span className="text-muted-foreground">
                  Spent {formatMoneyDisplay(row.spentTotal)}
                  {row.exists && row.totalAmount
                    ? ` of ${formatMoneyDisplay(row.totalAmount)}${
                        row.utilizationPct != null ? ` · ${row.utilizationPct}%` : ''
                      }${row.status ? ` · ${budgetStatusText(row.status)}` : ''}`
                    : ' · no plan'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-sm text-muted-foreground">
        Budget amounts count active expenses only.{' '}
        <Link href={routes.expenses(householdId)} className="underline">
          See expenses
        </Link>
      </p>
    </div>
  );
}
