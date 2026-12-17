'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { isMoneyString, isPositiveMoney, todayInTimezone } from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { ChoiceChips } from '@/components/forms/choice-chips';
import { DateField } from '@/components/forms/date-field';
import { MoneyInput } from '@/components/forms/money-input';
import { routes } from '@/config/routes';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { ApiError, errorText } from '@/lib/api/errors';
import { addDaysToDate, formatDateDisplay } from '@/lib/format/date';
import { formatMoneyDisplay } from '@/lib/format/money';
import { useHousehold } from '@/features/households/api/households';
import { useMembers } from '@/features/members/api/members';
import { useCategories, usePaymentMethods } from '@/features/catalog/api/catalog';
import { type ExpenseDto, useCreateExpense } from '../api/expenses';

type DateMode = 'today' | 'yesterday' | 'other';

export function AddExpenseScreen({ householdId }: { householdId: string }) {
  const router = useRouter();
  const { data: hh } = useHousehold(householdId);
  const categories = useCategories(householdId);
  const methods = usePaymentMethods(householdId);
  const members = useMembers(householdId);
  const create = useCreateExpense(householdId);
  const { key: idempotencyKey, rotate } = useIdempotencyKey();

  const today = todayInTimezone(new Date(), hh?.timezone);
  const [formNonce, setFormNonce] = useState(0);
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [dateMode, setDateMode] = useState<DateMode>('today');
  const [otherDate, setOtherDate] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [paidByMemberId, setPaidByMemberId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<{ candidates: ExpenseDto[]; addAnother: boolean } | null>(
    null,
  );

  const expenseDate =
    dateMode === 'today' ? today : dateMode === 'yesterday' ? addDaysToDate(today, -1) : otherDate;
  const activeCategories = (categories.data?.data ?? []).filter((c) => c.isActive && !c.archived);
  const activeMethods = (methods.data?.data ?? []).filter((m) => m.isActive && !m.archived);

  async function submit(options: { confirmDuplicate: boolean; addAnother: boolean }) {
    setError(null);
    setSaved(null);
    if (!isMoneyString(amount) || !isPositiveMoney(amount)) {
      setError('Enter an amount greater than zero.');
      return;
    }
    if (!categoryId) {
      setError('Pick a category.');
      return;
    }
    if (!expenseDate) {
      setError('Pick a date.');
      return;
    }
    try {
      const created = await create.mutateAsync({
        idempotencyKey,
        body: {
          amount,
          categoryId,
          expenseDate,
          paymentMethodId: paymentMethodId || undefined,
          paidByMemberId: paidByMemberId || undefined,
          description: description.trim() || undefined,
          notes: notes.trim() || undefined,
          ...(options.confirmDuplicate ? { confirmDuplicate: true } : {}),
        },
      });
      rotate();
      setDuplicates(null);
      if (options.addAnother) {
        setAmount('');
        setDescription('');
        setNotes('');
        setFormNonce((n) => n + 1);
        setSaved(`Saved ${formatMoneyDisplay(created.amount)} · ${created.category.name}`);
      } else {
        router.push(routes.expenses(householdId));
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'POSSIBLE_DUPLICATE_EXPENSE') {
        const candidates = (err.details?.candidates as ExpenseDto[] | undefined) ?? [];
        setDuplicates({ candidates, addAnother: options.addAnother });
        return;
      }
      setError(errorText(err, 'Could not save expense.'));
    }
  }

  return (
    <div className="space-y-8">
      <PageHeader title="Add expense" description="Amount, category, date. Everything else is optional." />

      <form
        className="max-w-xl space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          void submit({ confirmDuplicate: false, addAnother: false });
        }}
      >
        <label className="block space-y-2 text-sm">
          <span>Amount (PKR)</span>
          <MoneyInput
            key={formNonce}
            autoFocus
            placeholder="0.00"
            className="h-14 text-2xl"
            value={amount}
            onChange={(v) => {
              setAmount(v);
              setDuplicates(null);
            }}
          />
        </label>

        <div className="space-y-2 text-sm">
          <span>Category</span>
          {categories.data ? (
            <ChoiceChips
              label="Category"
              options={activeCategories.map((c) => ({ value: c.id, label: c.name }))}
              value={categoryId}
              onChange={(v) => {
                setCategoryId(v);
                setDuplicates(null);
              }}
            />
          ) : (
            <p className="text-muted-foreground">Loading categories…</p>
          )}
        </div>

        <div className="space-y-2 text-sm">
          <span>Date</span>
          <ChoiceChips
            label="Date"
            options={[
              { value: 'today', label: 'Today' },
              { value: 'yesterday', label: 'Yesterday' },
              { value: 'other', label: 'Other date' },
            ]}
            value={dateMode}
            onChange={(v) => {
              setDateMode(v as DateMode);
              setDuplicates(null);
            }}
          />
          {dateMode === 'other' ? (
            <DateField className="max-w-xs" value={otherDate} onChange={setOtherDate} />
          ) : null}
        </div>

        <details className="space-y-4 border-t border-border pt-4">
          <summary className="min-h-11 cursor-pointer text-sm text-muted-foreground">
            More details
          </summary>
          <div className="space-y-4 pt-2">
            <label className="block space-y-2 text-sm">
              <span>Description</span>
              <Input
                value={description}
                maxLength={500}
                placeholder="e.g. Weekly sabzi"
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label className="block space-y-2 text-sm">
              <span>Payment method</span>
              <select
                className="h-11 w-full rounded-md border border-border bg-background px-2"
                value={paymentMethodId}
                onChange={(e) => setPaymentMethodId(e.target.value)}
              >
                <option value="">Not specified</option>
                {activeMethods.map((m) => (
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
                <option value="">Me</option>
                {members.data?.data
                  .filter((m) => m.status === 'ACTIVE')
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName ?? m.fullName ?? 'Member'}
                    </option>
                  ))}
              </select>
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
          </div>
        </details>

        {duplicates ? (
          <section role="alert" className="space-y-3 rounded-md border border-border bg-muted/40 p-4">
            <p className="text-sm font-medium">This looks like something already recorded:</p>
            <ul className="space-y-1 text-sm text-muted-foreground">
              {duplicates.candidates.map((c) => (
                <li key={c.id}>
                  {formatDateDisplay(c.expenseDate)} · {c.category.name} ·{' '}
                  {formatMoneyDisplay(c.amount)}
                  {c.description ? ` · ${c.description}` : ''}
                  {c.paidBy ? ` · ${c.paidBy.displayName}` : ''}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={create.isPending}
                onClick={() =>
                  void submit({ confirmDuplicate: true, addAnother: duplicates.addAnother })
                }
              >
                Save anyway
              </Button>
              <Button type="button" variant="ghost" onClick={() => setDuplicates(null)}>
                Cancel
              </Button>
            </div>
          </section>
        ) : null}

        {error ? <p className="text-sm text-danger">{error}</p> : null}
        {saved ? <p className="text-sm text-success">{saved}</p> : null}

        {!duplicates ? (
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={create.isPending}>
              Save expense
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={create.isPending}
              onClick={() => void submit({ confirmDuplicate: false, addAnother: true })}
            >
              Save & add another
            </Button>
            <Button asChild variant="ghost">
              <Link href={routes.expenses(householdId)}>Cancel</Link>
            </Button>
          </div>
        ) : null}
      </form>
    </div>
  );
}
