'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  type CreateUtilityBillInput,
  isMoneyString,
  isNonNegativeMoney,
  todayInTimezone,
} from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/feedback/empty-state';
import { DateField } from '@/components/forms/date-field';
import { MoneyInput } from '@/components/forms/money-input';
import { routes } from '@/config/routes';
import { ApiError, errorText } from '@/lib/api/errors';
import { useHousehold } from '@/features/households/api/households';
import { useCreateUtilityBill, useUtilityAccounts, useUtilityBills } from '../api/utilities';

export function NewBillScreen({ householdId }: { householdId: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const presetAccountId = search.get('accountId') ?? '';
  const { data: hh } = useHousehold(householdId);
  const accounts = useUtilityAccounts(householdId);
  const create = useCreateUtilityBill(householdId);
  const today = todayInTimezone(new Date(), hh?.timezone);

  const [utilityAccountId, setUtilityAccountId] = useState(presetAccountId);
  const [billingPeriodStart, setBillingPeriodStart] = useState('');
  const [billingPeriodEnd, setBillingPeriodEnd] = useState('');
  const [dueDate, setDueDate] = useState<string>(today);
  const [amountDue, setAmountDue] = useState('');
  const [amountDueLate, setAmountDueLate] = useState('');
  const [unitsConsumed, setUnitsConsumed] = useState('');
  const [billReference, setBillReference] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [duplicateLink, setDuplicateLink] = useState<string | null>(null);
  const [confirmPossible, setConfirmPossible] = useState(false);

  const previousBills = useUtilityBills(householdId, {
    accountId: utilityAccountId || undefined,
  });

  useEffect(() => {
    if (presetAccountId) setUtilityAccountId(presetAccountId);
  }, [presetAccountId]);

  useEffect(() => {
    if (!utilityAccountId || billingPeriodStart) return;
    const latest = previousBills.data?.pages[0]?.data[0];
    if (latest?.billingPeriodEnd) {
      setBillingPeriodStart(latest.billingPeriodEnd);
    }
  }, [utilityAccountId, previousBills.data, billingPeriodStart]);

  const activeAccounts = accounts.data?.data.filter((a) => a.isActive) ?? [];

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setDuplicateLink(null);
    if (!utilityAccountId) {
      setError('Choose an account.');
      return;
    }
    if (!billingPeriodStart || !billingPeriodEnd || !dueDate) {
      setError('Enter billing period and due date.');
      return;
    }
    if (!isMoneyString(amountDue) || !isNonNegativeMoney(amountDue)) {
      setError('Enter a valid amount due.');
      return;
    }
    if (amountDueLate && (!isMoneyString(amountDueLate) || !isNonNegativeMoney(amountDueLate))) {
      setError('Enter a valid late amount, or leave it blank.');
      return;
    }
    try {
      const body: CreateUtilityBillInput = {
        utilityAccountId,
        billingPeriodStart: billingPeriodStart as CreateUtilityBillInput['billingPeriodStart'],
        billingPeriodEnd: billingPeriodEnd as CreateUtilityBillInput['billingPeriodEnd'],
        dueDate: dueDate as CreateUtilityBillInput['dueDate'],
        amountDue: amountDue as CreateUtilityBillInput['amountDue'],
        ...(amountDueLate
          ? { amountDueLate: amountDueLate as CreateUtilityBillInput['amountDueLate'] }
          : {}),
        ...(unitsConsumed.trim() ? { unitsConsumed: unitsConsumed.trim() } : {}),
        ...(billReference.trim() ? { billReference: billReference.trim() } : {}),
        ...(confirmPossible ? { confirmPossibleDuplicate: true } : {}),
      };
      const created = await create.mutateAsync(body);
      router.push(routes.utilityBill(householdId, created.id));
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DUPLICATE_BILL') {
        const existingId =
          typeof err.details?.existingBillId === 'string' ? err.details.existingBillId : null;
        setError('A bill already exists for this billing period.');
        if (existingId) setDuplicateLink(routes.utilityBill(householdId, existingId));
        return;
      }
      if (err instanceof ApiError && err.code === 'POSSIBLE_DUPLICATE_BILL') {
        setError('This looks similar to an existing bill. Confirm to save anyway.');
        setConfirmPossible(true);
        return;
      }
      setError(errorText(err, 'Could not save bill.'));
    }
  }

  if (accounts.data && activeAccounts.length === 0) {
    return (
      <div className="space-y-6">
        <Link
          href={routes.utilities(householdId)}
          className="min-h-11 inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
        >
          ← Utilities
        </Link>
        <EmptyState
          title="Add a utility account first"
          body="Bills belong to an account. Create one, then come back to record a bill."
        />
        <Button asChild>
          <Link href={routes.newUtilityAccount(householdId)}>Add account</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <Link
        href={routes.utilities(householdId)}
        className="min-h-11 inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
      >
        ← Utilities
      </Link>
      <PageHeader title="Add utility bill" description="Record billed amount and due date." />

      <form className="max-w-xl space-y-4" onSubmit={onSubmit}>
        <label className="block space-y-2 text-sm">
          <span>Account</span>
          <select
            className="h-11 w-full rounded-md border border-border bg-background px-2"
            value={utilityAccountId}
            onChange={(e) => {
              setUtilityAccountId(e.target.value);
              setBillingPeriodStart('');
            }}
          >
            <option value="">Select account</option>
            {activeAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nickname} ({a.providerName})
              </option>
            ))}
          </select>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-2 text-sm">
            <span>Period start</span>
            <DateField value={billingPeriodStart} onChange={setBillingPeriodStart} />
          </label>
          <label className="block space-y-2 text-sm">
            <span>Period end</span>
            <DateField value={billingPeriodEnd} onChange={setBillingPeriodEnd} />
          </label>
        </div>

        <label className="block space-y-2 text-sm">
          <span>Due date</span>
          <DateField value={dueDate} onChange={setDueDate} />
        </label>

        <label className="block space-y-2 text-sm">
          <span>Amount due (PKR)</span>
          <MoneyInput value={amountDue} onChange={setAmountDue} />
        </label>

        <label className="block space-y-2 text-sm">
          <span>Amount after due date (optional)</span>
          <MoneyInput value={amountDueLate} onChange={setAmountDueLate} />
        </label>

        <label className="block space-y-2 text-sm">
          <span>Units consumed (optional)</span>
          <Input
            value={unitsConsumed}
            inputMode="decimal"
            placeholder="0.000"
            onChange={(e) => setUnitsConsumed(e.target.value)}
          />
        </label>

        <label className="block space-y-2 text-sm">
          <span>Bill reference (optional)</span>
          <Input
            value={billReference}
            maxLength={60}
            onChange={(e) => setBillReference(e.target.value)}
          />
        </label>

        {confirmPossible ? (
          <p className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm">
            Possible duplicate detected. Submit again to confirm.
          </p>
        ) : null}

        {error ? (
          <p className="text-sm text-danger">
            {error}
            {duplicateLink ? (
              <>
                {' '}
                <Link href={duplicateLink} className="underline">
                  Open existing bill
                </Link>
              </>
            ) : null}
          </p>
        ) : null}

        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? 'Saving…' : confirmPossible ? 'Save anyway' : 'Save bill'}
        </Button>
      </form>
    </div>
  );
}
