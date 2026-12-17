'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  type YearMonth,
  addMonths,
  endOfMonth,
  isYearMonth,
  startOfMonth,
  todayInTimezone,
  yearMonthOf,
} from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { routes } from '@/config/routes';
import { formatDateDisplay, formatMonthDisplay } from '@/lib/format/date';
import { formatMoneyDisplay } from '@/lib/format/money';
import { useHousehold } from '@/features/households/api/households';
import { useCategories } from '@/features/catalog/api/catalog';
import { useExpenses } from '../api/expenses';

type Props = {
  householdId: string;
  initialMonth?: string;
};

export function ExpensesScreen({ householdId, initialMonth }: Props) {
  const router = useRouter();
  const { data: hh } = useHousehold(householdId);
  const currentMonth = yearMonthOf(todayInTimezone(new Date(), hh?.timezone));
  const [month, setMonth] = useState<YearMonth>(
    initialMonth && isYearMonth(initialMonth) ? initialMonth : currentMonth,
  );
  const [status, setStatus] = useState<'ACTIVE' | 'VOID'>('ACTIVE');
  const [categoryId, setCategoryId] = useState('');
  const categories = useCategories(householdId, true);
  const expenses = useExpenses(householdId, {
    from: startOfMonth(month),
    to: endOfMonth(month),
    categoryId: categoryId || undefined,
    status,
  });

  function changeMonth(next: string) {
    if (!isYearMonth(next)) return;
    setMonth(next);
    router.replace(`${routes.expenses(householdId)}?month=${next}`, { scroll: false });
  }

  const totals = expenses.data?.pages[0]?.totals;
  const rows = expenses.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <div className="space-y-8">
      <PageHeader title="Expenses" description="Everything the household has spent, month by month." />

      <div className="flex flex-wrap items-end gap-3">
        <Button asChild>
          <Link href={routes.newExpense(householdId)}>Add expense</Link>
        </Button>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            aria-label="Previous month"
            onClick={() => changeMonth(addMonths(month, -1))}
          >
            ←
          </Button>
          <Input
            type="month"
            aria-label="Month"
            className="w-44"
            value={month}
            onChange={(e) => changeMonth(e.target.value)}
          />
          <Button
            type="button"
            variant="ghost"
            aria-label="Next month"
            disabled={month >= currentMonth}
            onClick={() => changeMonth(addMonths(month, 1))}
          >
            →
          </Button>
        </div>
        <select
          aria-label="Category"
          className="h-11 rounded-md border border-border bg-background px-2 text-sm"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
        >
          <option value="">All categories</option>
          {categories.data?.data.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.archived ? ' (archived)' : ''}
            </option>
          ))}
        </select>
        <select
          aria-label="Status"
          className="h-11 rounded-md border border-border bg-background px-2 text-sm"
          value={status}
          onChange={(e) => setStatus(e.target.value as 'ACTIVE' | 'VOID')}
        >
          <option value="ACTIVE">Active</option>
          <option value="VOID">Voided</option>
        </select>
      </div>

      {totals ? (
        <section className="space-y-1 border-b border-border pb-4">
          <p className="text-sm text-muted-foreground">
            {status === 'ACTIVE' ? 'Spent' : 'Voided'} in {formatMonthDisplay(month)}
          </p>
          <p className="font-display text-3xl">{formatMoneyDisplay(totals.sum)}</p>
          <p className="text-sm text-muted-foreground">
            {totals.count} {totals.count === 1 ? 'expense' : 'expenses'}
          </p>
        </section>
      ) : null}

      {expenses.isError ? (
        <ErrorState body="Could not load expenses." />
      ) : !expenses.data ? (
        <p className="text-sm text-muted-foreground">Loading expenses…</p>
      ) : rows.length === 0 ? (
        <EmptyState
          title="No expenses"
          body={`Nothing recorded for ${formatMonthDisplay(month)} with these filters.`}
        />
      ) : (
        <section>
          {rows.map((e) => (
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
                  {e.paymentMethod ? ` · ${e.paymentMethod.name}` : ''}
                  {e.sourceType !== 'MANUAL' ? ` · ${e.sourceType.toLowerCase().replace('_', ' ')}` : ''}
                </p>
              </div>
              <p className={e.status === 'VOID' ? 'text-muted-foreground line-through' : 'font-medium'}>
                {formatMoneyDisplay(e.amount)}
              </p>
            </Link>
          ))}
          {expenses.hasNextPage ? (
            <Button
              type="button"
              variant="outline"
              className="mt-4"
              disabled={expenses.isFetchingNextPage}
              onClick={() => void expenses.fetchNextPage()}
            >
              Load more
            </Button>
          ) : null}
        </section>
      )}
    </div>
  );
}
