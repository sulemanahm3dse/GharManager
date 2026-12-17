'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  compareMoney,
  isMoneyString,
  isPositiveMoney,
  todayInTimezone,
} from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorState } from '@/components/feedback/error-state';
import { DateField } from '@/components/forms/date-field';
import { MoneyInput } from '@/components/forms/money-input';
import { routes } from '@/config/routes';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { errorText } from '@/lib/api/errors';
import { formatDateDisplay } from '@/lib/format/date';
import { formatMoneyDisplay } from '@/lib/format/money';
import { useHousehold } from '@/features/households/api/households';
import { useMembers } from '@/features/members/api/members';
import { usePaymentMethods } from '@/features/catalog/api/catalog';
import {
  useRecordPayment,
  useUtilityBill,
  useVoidPayment,
  useVoidUtilityBill,
} from '../api/utilities';

type Props = { householdId: string; billId: string };

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-2 border-b border-border py-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}

export function BillDetailScreen({ householdId, billId }: Props) {
  const { data: hh } = useHousehold(householdId);
  const bill = useUtilityBill(householdId, billId);
  const methods = usePaymentMethods(householdId);
  const members = useMembers(householdId);
  const recordPayment = useRecordPayment(householdId, billId);
  const voidBill = useVoidUtilityBill(householdId, billId);
  const voidPayment = useVoidPayment(householdId);
  const { key: idempotencyKey, rotate } = useIdempotencyKey();

  const today = todayInTimezone(new Date(), hh?.timezone);
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState<string>(today);
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [paidByMemberId, setPaidByMemberId] = useState('');
  const [reference, setReference] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidError, setVoidError] = useState<string | null>(null);
  const [voidPaymentId, setVoidPaymentId] = useState<string | null>(null);
  const [voidPaymentReason, setVoidPaymentReason] = useState('');
  const [voidPaymentError, setVoidPaymentError] = useState<string | null>(null);
  const [amountTouched, setAmountTouched] = useState(false);

  useEffect(() => {
    if (!bill.data || amountTouched) return;
    if (compareMoney(bill.data.outstanding, '0') > 0) {
      setAmount(bill.data.outstanding);
    }
  }, [bill.data, amountTouched]);

  if (bill.isError) {
    return <ErrorState title="Bill not found" body="It may have been removed or you lack access." />;
  }
  if (!bill.data || !hh) {
    return <p className="text-sm text-muted-foreground">Loading bill…</p>;
  }

  const b = bill.data;

  const isOpen = b.status === 'OPEN' || b.status === 'PARTIALLY_PAID';
  const canManage = hh.role === 'OWNER' || hh.role === 'ADMIN';
  const methodOptions = (methods.data?.data ?? []).filter((m) => m.isActive && !m.archived);
  const activePayments = b.payments.filter((p) => p.status === 'ACTIVE');

  async function onPay(e: React.FormEvent) {
    e.preventDefault();
    setPayError(null);
    if (!isMoneyString(amount) || !isPositiveMoney(amount)) {
      setPayError('Enter an amount greater than zero.');
      return;
    }
    try {
      await recordPayment.mutateAsync({
        body: {
          amount: amount as Parameters<typeof recordPayment.mutateAsync>[0]['body']['amount'],
          paymentDate: paymentDate as Parameters<
            typeof recordPayment.mutateAsync
          >[0]['body']['paymentDate'],
          ...(paymentMethodId ? { paymentMethodId } : {}),
          ...(paidByMemberId ? { paidByMemberId } : {}),
          ...(reference.trim() ? { reference: reference.trim() } : {}),
        },
        idempotencyKey,
      });
      rotate();
      setReference('');
      setAmountTouched(false);
    } catch (err) {
      setPayError(errorText(err, 'Could not record payment.'));
      rotate();
    }
  }

  return (
    <div className="space-y-10">
      <Link
        href={routes.utilities(householdId)}
        className="min-h-11 inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
      >
        ← Utilities
      </Link>

      <PageHeader
        title={b.account.nickname}
        description={`${formatDateDisplay(b.billingPeriodStart)}–${formatDateDisplay(b.billingPeriodEnd)} · Due ${formatDateDisplay(b.dueDate)}`}
      />

      {b.status === 'VOID' ? (
        <p role="status" className="rounded-md border border-danger/30 bg-danger/5 p-3 text-sm">
          Voided{b.voidReason ? `: ${b.voidReason}` : ''}
        </p>
      ) : null}

      {b.isUnusuallyHigh ? (
        <p role="status" className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm">
          Flagged as unusually high
          {b.highBill
            ? ` (${b.highBill.ratio.toFixed(1)}× the ${b.highBill.basis.toLowerCase()} average of ${formatMoneyDisplay(b.highBill.average)})`
            : ''}
          .
        </p>
      ) : null}

      <section className="max-w-xl">
        <Field label="Status" value={b.status.replace('_', ' ')} />
        <Field label="Billed" value={formatMoneyDisplay(b.amountDue)} />
        {b.amountDueLate ? (
          <Field label="After due date" value={formatMoneyDisplay(b.amountDueLate)} />
        ) : null}
        <Field label="Paid" value={formatMoneyDisplay(b.paidAmount)} />
        <Field
          label="Outstanding"
          value={
            <span className={b.isOverdue ? 'text-danger' : undefined}>
              {formatMoneyDisplay(b.outstanding)}
              {b.isOverdue ? ' (overdue)' : ''}
            </span>
          }
        />
        <Field label="Payable today" value={formatMoneyDisplay(b.payableToday)} />
        {b.unitsConsumed ? (
          <Field
            label="Units"
            value={`${b.unitsConsumed}${b.account.unit ? ` ${b.account.unit}` : ''}`}
          />
        ) : null}
        {b.billReference ? <Field label="Reference" value={b.billReference} /> : null}
        <Field
          label="Account"
          value={
            <Link
              href={routes.utilityAccount(householdId, b.utilityAccountId)}
              className="underline"
            >
              {b.account.nickname}
            </Link>
          }
        />
      </section>

      {isOpen ? (
        <section className="max-w-md space-y-4 border-t border-border pt-8">
          <h2 className="font-display text-xl">Record payment</h2>
          <form className="space-y-4" onSubmit={onPay}>
            <label className="block space-y-2 text-sm">
              <span>Amount (PKR)</span>
              <MoneyInput
                value={amount}
                onChange={(v) => {
                  setAmountTouched(true);
                  setAmount(v);
                }}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setAmountTouched(true);
                  setAmount(b.outstanding);
                }}
              >
                Pay outstanding ({formatMoneyDisplay(b.outstanding)})
              </Button>
            </div>
            <label className="block space-y-2 text-sm">
              <span>Payment date</span>
              <DateField value={paymentDate} onChange={setPaymentDate} />
            </label>
            <label className="block space-y-2 text-sm">
              <span>Payment method (optional)</span>
              <select
                className="h-11 w-full rounded-md border border-border bg-background px-2"
                value={paymentMethodId}
                onChange={(e) => setPaymentMethodId(e.target.value)}
              >
                <option value="">None</option>
                {methodOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-2 text-sm">
              <span>Paid by (optional)</span>
              <select
                className="h-11 w-full rounded-md border border-border bg-background px-2"
                value={paidByMemberId}
                onChange={(e) => setPaidByMemberId(e.target.value)}
              >
                <option value="">None</option>
                {(members.data?.data ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName ?? m.fullName}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-2 text-sm">
              <span>Reference (optional)</span>
              <Input
                value={reference}
                maxLength={60}
                onChange={(e) => setReference(e.target.value)}
              />
            </label>
            {payError ? <p className="text-sm text-danger">{payError}</p> : null}
            <Button type="submit" disabled={recordPayment.isPending}>
              {recordPayment.isPending ? 'Saving…' : 'Save payment'}
            </Button>
          </form>
        </section>
      ) : null}

      <section className="space-y-3 border-t border-border pt-8">
        <h2 className="font-display text-xl">Payments</h2>
        {b.payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No payments yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {b.payments.map((p) => (
              <li key={p.id} className="space-y-2 py-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <span>
                    {formatDateDisplay(p.paymentDate)}
                    {p.paidBy ? ` · ${p.paidBy.displayName}` : ''}
                    {p.status === 'VOID' ? (
                      <span className="ml-2 text-danger">Void</span>
                    ) : null}
                  </span>
                  <span className="font-medium">{formatMoneyDisplay(p.amount)}</span>
                </div>
                {p.expenseId ? (
                  <Link
                    href={routes.expense(householdId, p.expenseId)}
                    className="text-muted-foreground underline"
                  >
                    View linked expense
                  </Link>
                ) : null}
                {canManage && p.status === 'ACTIVE' ? (
                  voidPaymentId === p.id ? (
                    <div className="max-w-md space-y-2">
                      <Input
                        value={voidPaymentReason}
                        minLength={3}
                        placeholder="Reason"
                        onChange={(e) => setVoidPaymentReason(e.target.value)}
                      />
                      {voidPaymentError ? (
                        <p className="text-danger">{voidPaymentError}</p>
                      ) : null}
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={
                            voidPaymentReason.trim().length < 3 || voidPayment.isPending
                          }
                          onClick={() => {
                            setVoidPaymentError(null);
                            voidPayment
                              .mutateAsync({
                                paymentId: p.id,
                                reason: voidPaymentReason.trim(),
                              })
                              .then(() => {
                                setVoidPaymentId(null);
                                setVoidPaymentReason('');
                              })
                              .catch((err: unknown) =>
                                setVoidPaymentError(
                                  errorText(err, 'Could not void payment.'),
                                ),
                              );
                          }}
                        >
                          Confirm void
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setVoidPaymentId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setVoidPaymentId(p.id)}
                    >
                      Void payment
                    </Button>
                  )
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {activePayments.length === 0 && b.payments.length > 0 ? (
          <p className="text-sm text-muted-foreground">All payments on this bill are voided.</p>
        ) : null}
      </section>

      {canManage && isOpen ? (
        <section className="max-w-md space-y-4 border-t border-border pt-8">
          <h2 className="font-display text-xl text-danger">Void bill</h2>
          <p className="text-sm text-muted-foreground">
            Voiding a bill also voids its active payments and linked expenses.
          </p>
          <label className="block space-y-2 text-sm">
            <span>Reason</span>
            <Input
              value={voidReason}
              minLength={3}
              maxLength={300}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="e.g. Entered twice"
            />
          </label>
          {voidError ? <p className="text-sm text-danger">{voidError}</p> : null}
          <Button
            type="button"
            variant="outline"
            disabled={voidReason.trim().length < 3 || voidBill.isPending}
            onClick={() => {
              setVoidError(null);
              voidBill
                .mutateAsync(voidReason.trim())
                .then(() => setVoidReason(''))
                .catch((err: unknown) => setVoidError(errorText(err, 'Could not void bill.')));
            }}
          >
            Void bill
          </Button>
        </section>
      ) : null}
    </div>
  );
}
