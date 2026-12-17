'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  type DateOnly,
  compareMoney,
  todayInTimezone,
} from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorState } from '@/components/feedback/error-state';
import { ChoiceChips } from '@/components/forms/choice-chips';
import { DateField } from '@/components/forms/date-field';
import { MoneyInput } from '@/components/forms/money-input';
import { routes } from '@/config/routes';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { ApiError, errorText } from '@/lib/api/errors';
import { formatDateDisplay } from '@/lib/format/date';
import { formatMoneyDisplay } from '@/lib/format/money';
import { useHousehold } from '@/features/households/api/households';
import { useMembers } from '@/features/members/api/members';
import { usePaymentMethods } from '@/features/catalog/api/catalog';
import { useCurrentUser } from '@/features/auth/api/me';
import {
  type CompleteMaintenanceResult,
  useCancelMaintenanceTask,
  useCompleteMaintenanceTask,
  useMaintenanceTask,
  useUpdateMaintenanceTask,
  useVoidMaintenanceCompletion,
} from '../api/maintenance';

type Props = { householdId: string; taskId: string };

export function MaintenanceTaskScreen({ householdId, taskId }: Props) {
  const router = useRouter();
  const { data: hh } = useHousehold(householdId);
  const { data: me } = useCurrentUser();
  const task = useMaintenanceTask(householdId, taskId);
  const methods = usePaymentMethods(householdId);
  const members = useMembers(householdId);
  const update = useUpdateMaintenanceTask(householdId, taskId);
  const cancel = useCancelMaintenanceTask(householdId, taskId);
  const complete = useCompleteMaintenanceTask(householdId, taskId);
  const voidCompletion = useVoidMaintenanceCompletion(householdId);
  const { key: idempotencyKey, rotate } = useIdempotencyKey();

  const [error, setError] = useState<string | null>(null);
  const [showComplete, setShowComplete] = useState(false);
  const [completedOn, setCompletedOn] = useState('');
  const [actualCost, setActualCost] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [paidByMemberId, setPaidByMemberId] = useState('');
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const [completeResult, setCompleteResult] = useState<CompleteMaintenanceResult | null>(null);

  const [voidReason, setVoidReason] = useState('');
  const [voidingId, setVoidingId] = useState<string | null>(null);

  const [editTitle, setEditTitle] = useState('');
  const [editDue, setEditDue] = useState('');
  const [editing, setEditing] = useState(false);

  const today = todayInTimezone(new Date(), hh?.timezone);
  const canManage = hh?.role === 'OWNER' || hh?.role === 'ADMIN';
  const data = task.data;
  const isPending = data?.status === 'PENDING';

  const latestActive = useMemo(() => {
    const active = (data?.completions ?? []).filter((c) => c.status === 'ACTIVE');
    return active[0] ?? null;
  }, [data?.completions]);

  const costAboveZero = actualCost !== '' && compareMoney(actualCost, '0') > 0;

  async function onSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setError(null);
    try {
      await update.mutateAsync({
        updatedAt: data.updatedAt,
        ...(editTitle.trim() && editTitle.trim() !== data.title
          ? { title: editTitle.trim() }
          : {}),
        ...(editDue && editDue !== data.dueDate ? { dueDate: editDue as DateOnly } : {}),
      });
      setEditing(false);
    } catch (err) {
      setError(errorText(err, 'Could not update task.'));
    }
  }

  async function onComplete(options: { confirmDuplicate?: boolean } = {}) {
    setError(null);
    try {
      const result = await complete.mutateAsync({
        idempotencyKey,
        body: {
          completedOn: (completedOn || today) as DateOnly,
          actualCost: actualCost || undefined,
          notes: notes.trim() || undefined,
          paymentMethodId: paymentMethodId || undefined,
          paidByMemberId: paidByMemberId || undefined,
          ...(options.confirmDuplicate || confirmDuplicate
            ? { confirmDuplicate: true }
            : {}),
        },
      });
      rotate();
      setConfirmDuplicate(false);
      setShowComplete(false);
      setCompleteResult(result);
      await task.refetch();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'POSSIBLE_DUPLICATE_EXPENSE') {
        setConfirmDuplicate(true);
        setError(errorText(err, 'A similar expense may already exist.'));
        return;
      }
      setError(errorText(err, 'Could not complete task.'));
      rotate();
    }
  }

  async function onVoid() {
    if (!voidingId) return;
    setError(null);
    if (voidReason.trim().length < 3) {
      setError('Enter a reason (at least 3 characters).');
      return;
    }
    try {
      await voidCompletion.mutateAsync({
        completionId: voidingId,
        body: { reason: voidReason.trim() },
      });
      setVoidingId(null);
      setVoidReason('');
      setCompleteResult(null);
    } catch (err) {
      setError(errorText(err, 'Could not undo completion.'));
    }
  }

  if (task.isError) {
    return <ErrorState body={errorText(task.error, 'Could not load task.')} />;
  }
  if (task.isLoading || !data) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }

  const activeMethods = (methods.data?.data ?? []).filter((m) => m.isActive && !m.archived);
  const myMemberId = members.data?.data.find((m) => m.userId === me?.user.id)?.id;
  const canCancel = isPending && (canManage || data.createdByMemberId === myMemberId);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title={data.title}
          description={`${data.category} · ${data.status}${
            data.isOverdue ? ' · Overdue' : ''
          } · Due ${formatDateDisplay(data.dueDate)}`}
        />
        <Link href={routes.maintenance(householdId)} className="text-sm text-muted-foreground">
          All tasks
        </Link>
      </div>

      {data.estimatedCost ? (
        <p className="text-sm">Estimated {formatMoneyDisplay(data.estimatedCost)}</p>
      ) : null}
      {data.recurrence ? (
        <p className="text-sm text-muted-foreground">
          Every {data.recurrence.every} {data.recurrence.unit.toLowerCase()} (
          {data.recurrence.basis === 'FIXED' ? 'fixed calendar' : 'from completion'})
        </p>
      ) : null}
      {data.description ? <p className="text-sm">{data.description}</p> : null}

      {error ? <p className="text-sm text-danger">{error}</p> : null}

      {completeResult ? (
        <div className="space-y-2 border border-border p-4">
          <p className="font-medium">Completion recorded</p>
          {completeResult.nextDueDate ? (
            <p className="text-sm">Next due {formatDateDisplay(completeResult.nextDueDate)}</p>
          ) : null}
          {completeResult.expense ? (
            <Link
              href={routes.expense(householdId, completeResult.expense.id)}
              className="text-sm text-primary underline"
            >
              View expense ({formatMoneyDisplay(completeResult.expense.amount)})
            </Link>
          ) : (
            <p className="text-sm text-muted-foreground">No expense (zero or no cost).</p>
          )}
        </div>
      ) : null}

      {isPending && !editing ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setEditing(true);
            setEditTitle(data.title);
            setEditDue(data.dueDate);
          }}
        >
          Edit
        </Button>
      ) : null}

      {editing ? (
        <form onSubmit={onSaveEdit} className="space-y-3">
          <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={80} />
          <DateField value={editDue} onChange={setEditDue} />
          <div className="flex gap-2">
            <Button type="submit" disabled={update.isPending}>
              Save
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {isPending ? (
        <section className="space-y-4 border-t border-border pt-6">
          {!showComplete ? (
            <Button
              type="button"
              onClick={() => {
                setShowComplete(true);
                setCompletedOn(today);
                setError(null);
              }}
            >
              Mark done
            </Button>
          ) : (
            <div className="space-y-3">
              <h2 className="font-display text-xl">Complete task</h2>
              <div>
                <label className="mb-1 block text-sm text-muted-foreground">Completed on</label>
                <DateField value={completedOn || today} onChange={setCompletedOn} />
              </div>
              <div>
                <label className="mb-1 block text-sm text-muted-foreground">
                  Actual cost (optional — creates expense if above 0)
                </label>
                <MoneyInput value={actualCost} onChange={setActualCost} placeholder="0.00" />
              </div>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notes"
                maxLength={1000}
              />
              {costAboveZero && activeMethods.length > 0 ? (
                <div>
                  <p className="mb-1 text-sm text-muted-foreground">Payment method</p>
                  <ChoiceChips
                    label="Payment method"
                    value={paymentMethodId}
                    onChange={setPaymentMethodId}
                    options={activeMethods.map((m) => ({ value: m.id, label: m.name }))}
                  />
                </div>
              ) : null}
              {costAboveZero && (members.data?.data.length ?? 0) > 0 ? (
                <div>
                  <p className="mb-1 text-sm text-muted-foreground">Paid by</p>
                  <ChoiceChips
                    label="Paid by"
                    value={paidByMemberId}
                    onChange={setPaidByMemberId}
                    options={(members.data?.data ?? []).map((m) => ({
                      value: m.id,
                      label: m.displayName ?? m.fullName ?? 'Member',
                    }))}
                  />
                </div>
              ) : null}
              {confirmDuplicate ? (
                <p className="text-sm text-warning">
                  A similar expense may already exist. Confirm to save anyway.
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={complete.isPending}
                  onClick={() => void onComplete({ confirmDuplicate })}
                >
                  {confirmDuplicate ? 'Confirm & complete' : 'Complete'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setShowComplete(false);
                    setConfirmDuplicate(false);
                    rotate();
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </section>
      ) : null}

      <section className="space-y-3 border-t border-border pt-6">
        <h2 className="font-display text-xl">History</h2>
        {(data.completions?.length ?? 0) === 0 ? (
          <p className="text-sm text-muted-foreground">No completions yet.</p>
        ) : (
          <ul className="space-y-3">
            {data.completions!.map((c) => (
              <li key={c.id} className="border-b border-border py-2 text-sm">
                <p>
                  {formatDateDisplay(c.completedOn)}
                  {c.actualCost ? ` · ${formatMoneyDisplay(c.actualCost)}` : ' · no cost'}
                  {c.status === 'VOID' ? (
                    <span className="ml-2 text-muted-foreground">Void</span>
                  ) : null}
                </p>
                {c.expenseId && c.status === 'ACTIVE' ? (
                  <Link
                    href={routes.expense(householdId, c.expenseId)}
                    className="text-primary underline"
                  >
                    Expense
                  </Link>
                ) : null}
                {canManage && latestActive?.id === c.id && c.status === 'ACTIVE' ? (
                  voidingId === c.id ? (
                    <div className="mt-2 space-y-2">
                      <Input
                        value={voidReason}
                        onChange={(e) => setVoidReason(e.target.value)}
                        placeholder="Reason"
                        maxLength={300}
                      />
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={voidCompletion.isPending}
                          onClick={() => void onVoid()}
                        >
                          Confirm undo
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setVoidingId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="mt-2"
                      onClick={() => setVoidingId(c.id)}
                    >
                      Undo completion
                    </Button>
                  )
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {canCancel ? (
        <Button
          type="button"
          variant="ghost"
          disabled={cancel.isPending}
          onClick={() =>
            void cancel
              .mutateAsync()
              .then(() => router.push(routes.maintenance(householdId)))
              .catch((err: unknown) => setError(errorText(err, 'Could not cancel.')))
          }
        >
          Cancel task
        </Button>
      ) : null}
    </div>
  );
}
