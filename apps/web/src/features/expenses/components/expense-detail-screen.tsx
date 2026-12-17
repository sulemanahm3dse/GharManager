'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  type ExpenseSourceType,
  can,
  isMoneyString,
  isPositiveMoney,
  normalizeMoney,
} from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorState } from '@/components/feedback/error-state';
import { DateField } from '@/components/forms/date-field';
import { MoneyInput } from '@/components/forms/money-input';
import { routes } from '@/config/routes';
import { errorText } from '@/lib/api/errors';
import { formatDateDisplay } from '@/lib/format/date';
import { formatMoneyDisplay } from '@/lib/format/money';
import { useCurrentUser } from '@/features/auth';
import { useHousehold } from '@/features/households/api/households';
import { useMembers } from '@/features/members/api/members';
import { useCategories, usePaymentMethods } from '@/features/catalog/api/catalog';
import {
  type ExpenseDetailDto,
  type UpdateExpenseBody,
  useExpense,
  useUpdateExpense,
  useVoidExpense,
} from '../api/expenses';

const SOURCE_LABELS: Record<ExpenseSourceType, string> = {
  MANUAL: 'Added manually',
  UTILITY_PAYMENT: 'Utility payment',
  RECURRING: 'Recurring expense',
  GROCERY_TRIP: 'Grocery trip',
  MAINTENANCE: 'Maintenance',
};

type Props = { householdId: string; expenseId: string };

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-2 border-b border-border py-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}

function EditExpenseForm({
  householdId,
  expense,
  onDone,
}: {
  householdId: string;
  expense: ExpenseDetailDto;
  onDone: () => void;
}) {
  const update = useUpdateExpense(householdId, expense.id);
  const categories = useCategories(householdId);
  const methods = usePaymentMethods(householdId);
  const members = useMembers(householdId);
  const [amount, setAmount] = useState(expense.amount);
  const [categoryId, setCategoryId] = useState(expense.categoryId);
  const [expenseDate, setExpenseDate] = useState(expense.expenseDate);
  const [paymentMethodId, setPaymentMethodId] = useState(expense.paymentMethodId ?? '');
  const [paidByMemberId, setPaidByMemberId] = useState(expense.paidByMemberId ?? '');
  const [description, setDescription] = useState(expense.description ?? '');
  const [notes, setNotes] = useState(expense.notes ?? '');
  const [error, setError] = useState<string | null>(null);

  const categoryOptions = (categories.data?.data ?? []).filter(
    (c) => (c.isActive && !c.archived) || c.id === expense.categoryId,
  );
  const methodOptions = (methods.data?.data ?? []).filter(
    (m) => (m.isActive && !m.archived) || m.id === expense.paymentMethodId,
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!isMoneyString(amount) || !isPositiveMoney(amount)) {
      setError('Enter an amount greater than zero.');
      return;
    }
    const body: UpdateExpenseBody = { updatedAt: expense.updatedAt };
    if (normalizeMoney(amount) !== expense.amount) body.amount = amount;
    if (categoryId !== expense.categoryId) body.categoryId = categoryId;
    if (expenseDate !== expense.expenseDate) body.expenseDate = expenseDate;
    if (paymentMethodId !== (expense.paymentMethodId ?? '')) {
      body.paymentMethodId = paymentMethodId || null;
    }
    if (paidByMemberId !== (expense.paidByMemberId ?? '')) {
      body.paidByMemberId = paidByMemberId || null;
    }
    if (description.trim() !== (expense.description ?? '')) {
      body.description = description.trim() || null;
    }
    if (notes.trim() !== (expense.notes ?? '')) body.notes = notes.trim() || null;
    if (Object.keys(body).length === 1) {
      onDone();
      return;
    }
    try {
      await update.mutateAsync(body);
      onDone();
    } catch (err) {
      setError(errorText(err, 'Could not save changes.'));
    }
  }

  return (
    <form className="max-w-xl space-y-4" onSubmit={onSubmit}>
      <label className="block space-y-2 text-sm">
        <span>Amount (PKR)</span>
        <MoneyInput value={amount} onChange={setAmount} />
      </label>
      <label className="block space-y-2 text-sm">
        <span>Category</span>
        <select
          className="h-11 w-full rounded-md border border-border bg-background px-2"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
        >
          {categoryOptions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-2 text-sm">
        <span>Date</span>
        <DateField value={expenseDate} onChange={setExpenseDate} />
      </label>
      <label className="block space-y-2 text-sm">
        <span>Payment method</span>
        <select
          className="h-11 w-full rounded-md border border-border bg-background px-2"
          value={paymentMethodId}
          onChange={(e) => setPaymentMethodId(e.target.value)}
        >
          <option value="">Not specified</option>
          {methodOptions.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-2 text-sm">
        <span>Paid by</span>
        <select
          className="h-11 w-full rounded-md border border-border bg-background px-2"
          value={paidByMemberId}
          onChange={(e) => setPaidByMemberId(e.target.value)}
        >
          <option value="">Not specified</option>
          {members.data?.data.map((m) => (
            <option key={m.id} value={m.id}>
              {m.displayName ?? m.fullName ?? 'Member'}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-2 text-sm">
        <span>Description</span>
        <Input value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <label className="block space-y-2 text-sm">
        <span>Notes</span>
        <textarea
          className="min-h-24 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          value={notes}
          maxLength={2000}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={update.isPending}>
          Save changes
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function ExpenseDetailScreen({ householdId, expenseId }: Props) {
  const { data: hh } = useHousehold(householdId);
  const { data: me } = useCurrentUser();
  const members = useMembers(householdId);
  const expense = useExpense(householdId, expenseId);
  const voidExpense = useVoidExpense(householdId, expenseId);
  const [editing, setEditing] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voidError, setVoidError] = useState<string | null>(null);

  if (expense.isError) {
    return <ErrorState title="Expense not found" body="It may have been removed or you lack access." />;
  }
  if (!expense.data || !hh) {
    return <p className="text-sm text-muted-foreground">Loading expense…</p>;
  }

  const e = expense.data;
  const myMemberId = members.data?.data.find((m) => m.userId === me?.user.id)?.id;
  const isActive = e.status === 'ACTIVE';
  const canEdit =
    isActive &&
    can(hh.role, 'expenses.edit') &&
    (hh.role !== 'MEMBER' || e.createdByMemberId === myMemberId);
  const canVoid = isActive && can(hh.role, 'expenses.void');

  return (
    <div className="space-y-8">
      <Link
        href={routes.expenses(householdId)}
        className="min-h-11 inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
      >
        ← Expenses
      </Link>
      <PageHeader
        title={formatMoneyDisplay(e.amount)}
        description={`${e.category.name} · ${formatDateDisplay(e.expenseDate)}`}
      />

      {!isActive ? (
        <p role="status" className="rounded-md border border-danger/30 bg-danger/5 p-3 text-sm">
          Voided{e.voidedAt ? ` on ${new Date(e.voidedAt).toLocaleDateString()}` : ''}
          {e.voidReason ? `: ${e.voidReason}` : ''}
        </p>
      ) : null}

      {editing ? (
        <EditExpenseForm householdId={householdId} expense={e} onDone={() => setEditing(false)} />
      ) : (
        <section className="max-w-xl">
          <Field label="Category" value={e.category.name} />
          <Field label="Date" value={formatDateDisplay(e.expenseDate)} />
          <Field label="Paid by" value={e.paidBy?.displayName ?? '—'} />
          <Field label="Payment method" value={e.paymentMethod?.name ?? '—'} />
          <Field label="Description" value={e.description ?? '—'} />
          {e.notes ? <Field label="Notes" value={e.notes} /> : null}
          <Field
            label="Source"
            value={
              SOURCE_LABELS[e.sourceType] +
              (e.source?.scheduledDate ? ` (${formatDateDisplay(e.source.scheduledDate)})` : '')
            }
          />
          <Field label="Recorded by" value={e.createdBy?.displayName ?? '—'} />
          {canEdit ? (
            <Button type="button" variant="outline" className="mt-4" onClick={() => setEditing(true)}>
              Edit expense
            </Button>
          ) : null}
        </section>
      )}

      {canVoid && !editing ? (
        <section className="max-w-md space-y-4 border-t border-border pt-8">
          <h2 className="font-display text-xl text-danger">Void expense</h2>
          <p className="text-sm text-muted-foreground">
            Voided expenses stay in history but no longer count toward totals or budgets.
          </p>
          <label className="block space-y-2 text-sm">
            <span>Reason</span>
            <Input
              value={voidReason}
              minLength={3}
              maxLength={300}
              onChange={(ev) => setVoidReason(ev.target.value)}
              placeholder="e.g. Entered twice"
            />
          </label>
          {voidError ? <p className="text-sm text-danger">{voidError}</p> : null}
          <Button
            type="button"
            variant="outline"
            disabled={voidReason.trim().length < 3 || voidExpense.isPending}
            onClick={() => {
              setVoidError(null);
              voidExpense
                .mutateAsync(voidReason.trim())
                .then(() => setVoidReason(''))
                .catch((err: unknown) => setVoidError(errorText(err, 'Could not void expense.')));
            }}
          >
            Void expense
          </Button>
        </section>
      ) : null}
    </div>
  );
}
