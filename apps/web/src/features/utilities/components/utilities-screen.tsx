'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { type BillStatus, UTILITY_TYPES, addMoney, compareMoney } from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { routes } from '@/config/routes';
import { formatDateDisplay } from '@/lib/format/date';
import { formatMoneyDisplay } from '@/lib/format/money';
import { useUtilityAccounts, useUtilityBills, type UtilityBillDto } from '../api/utilities';

type Props = { householdId: string };

type Tab = 'accounts' | 'bills';
type BillFilter = 'ALL' | 'UNPAID' | 'OVERDUE' | 'PAID' | 'HIGH';

const TYPE_LABEL: Record<(typeof UTILITY_TYPES)[number], string> = {
  ELECTRICITY: 'Electricity',
  GAS: 'Gas',
  WATER: 'Water',
  INTERNET: 'Internet',
  MOBILE: 'Mobile',
  OTHER: 'Other',
};

function statusLabel(status: BillStatus) {
  switch (status) {
    case 'OPEN':
      return 'Open';
    case 'PARTIALLY_PAID':
      return 'Partial';
    case 'PAID':
      return 'Paid';
    case 'VOID':
      return 'Void';
  }
}

function billQuery(filter: BillFilter): {
  status?: BillStatus;
  overdue?: boolean;
  unusuallyHigh?: boolean;
} {
  switch (filter) {
    case 'UNPAID':
      return { status: 'OPEN' };
    case 'OVERDUE':
      return { overdue: true };
    case 'PAID':
      return { status: 'PAID' };
    case 'HIGH':
      return { unusuallyHigh: true };
    default:
      return {};
  }
}

function BillRow({ householdId, bill }: { householdId: string; bill: UtilityBillDto }) {
  return (
    <Link
      href={routes.utilityBill(householdId, bill.id)}
      className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 hover:bg-muted/40"
    >
      <div>
        <p className="font-medium">
          {bill.account.nickname}
          {bill.isUnusuallyHigh ? (
            <span className="ml-2 text-sm font-normal text-warning">High</span>
          ) : null}
          {bill.isOverdue ? (
            <span className="ml-2 text-sm font-normal text-danger">Overdue</span>
          ) : null}
        </p>
        <p className="text-sm text-muted-foreground">
          Due {formatDateDisplay(bill.dueDate)} · {statusLabel(bill.status)} ·{' '}
          {formatDateDisplay(bill.billingPeriodStart)}–{formatDateDisplay(bill.billingPeriodEnd)}
        </p>
      </div>
      <div className="text-right">
        <p className="font-medium">{formatMoneyDisplay(bill.amountDue)}</p>
        {compareMoney(bill.outstanding, '0') > 0 ? (
          <p className="text-sm text-muted-foreground">
            Outstanding {formatMoneyDisplay(bill.outstanding)}
          </p>
        ) : null}
      </div>
    </Link>
  );
}

export function UtilitiesScreen({ householdId }: Props) {
  const [tab, setTab] = useState<Tab>('accounts');
  const [billFilter, setBillFilter] = useState<BillFilter>('ALL');
  const accounts = useUtilityAccounts(householdId);
  const openBills = useUtilityBills(householdId, { status: 'OPEN' });
  const partialBills = useUtilityBills(householdId, { status: 'PARTIALLY_PAID' });
  const bills = useUtilityBills(householdId, billQuery(billFilter));

  const outstandingByAccount = useMemo(() => {
    const map = new Map<string, { outstanding: string; dueDate: string | null; status: string | null }>();
    const rows = [
      ...(openBills.data?.pages.flatMap((p) => p.data) ?? []),
      ...(partialBills.data?.pages.flatMap((p) => p.data) ?? []),
    ];
    for (const bill of rows) {
      const prev = map.get(bill.utilityAccountId);
      const outstanding = addMoney(prev?.outstanding ?? '0.00', bill.outstanding);
      const dueDate =
        !prev?.dueDate || bill.dueDate < prev.dueDate ? bill.dueDate : prev.dueDate;
      map.set(bill.utilityAccountId, {
        outstanding,
        dueDate,
        status: bill.status,
      });
    }
    return map;
  }, [openBills.data, partialBills.data]);

  const billRows = bills.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title="Utilities"
          description="Accounts, bills, and meter readings for the household."
        />
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href={routes.newUtilityAccount(householdId)}>Add account</Link>
          </Button>
          <Button asChild>
            <Link href={routes.newUtilityBill(householdId)}>Add bill</Link>
          </Button>
        </div>
      </div>

      <div className="flex gap-2 border-b border-border">
        {(['accounts', 'bills'] as const).map((key) => (
          <button
            key={key}
            type="button"
            className={`min-h-11 px-3 text-sm ${
              tab === key
                ? 'border-b-2 border-primary font-medium text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            onClick={() => setTab(key)}
          >
            {key === 'accounts' ? 'Accounts' : 'Bills'}
          </button>
        ))}
      </div>

      {tab === 'accounts' ? (
        accounts.isError ? (
          <ErrorState body="Could not load utility accounts." />
        ) : !accounts.data ? (
          <p className="text-sm text-muted-foreground">Loading accounts…</p>
        ) : accounts.data.data.length === 0 ? (
          <EmptyState
            title="No utility accounts yet"
            body="Add your first electricity, gas, water, internet, or mobile account."
          />
        ) : (
          <ul className="space-y-3">
            {accounts.data.data.map((a) => {
              const bal = outstandingByAccount.get(a.id);
              return (
                <li
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-4"
                >
                  <div>
                    <Link
                      href={routes.utilityAccount(householdId, a.id)}
                      className="font-medium hover:underline"
                    >
                      {a.nickname}
                    </Link>
                    <p className="text-sm text-muted-foreground">
                      {TYPE_LABEL[a.utilityType]} · {a.providerName}
                      {bal?.dueDate ? ` · Next due ${formatDateDisplay(bal.dueDate)}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="text-right text-sm">
                      {bal && compareMoney(bal.outstanding, '0') > 0 ? (
                        <p className="font-medium">{formatMoneyDisplay(bal.outstanding)} due</p>
                      ) : (
                        <p className="text-muted-foreground">No open balance</p>
                      )}
                    </div>
                    <Button asChild size="sm" variant="outline">
                      <Link href={routes.newUtilityBill(householdId, a.id)}>Add bill</Link>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(['ALL', 'UNPAID', 'OVERDUE', 'PAID', 'HIGH'] as const).map((f) => (
              <Button
                key={f}
                type="button"
                size="sm"
                variant={billFilter === f ? 'default' : 'outline'}
                onClick={() => setBillFilter(f)}
              >
                {f === 'ALL'
                  ? 'All'
                  : f === 'UNPAID'
                    ? 'Unpaid'
                    : f === 'OVERDUE'
                      ? 'Overdue'
                      : f === 'PAID'
                        ? 'Paid'
                        : 'High'}
              </Button>
            ))}
          </div>
          {bills.isError ? (
            <ErrorState body="Could not load bills." />
          ) : !bills.data ? (
            <p className="text-sm text-muted-foreground">Loading bills…</p>
          ) : billRows.length === 0 ? (
            <EmptyState title="No bills" body="No bills recorded for this filter." />
          ) : (
            <div>
              {billRows.map((bill) => (
                <BillRow key={bill.id} householdId={householdId} bill={bill} />
              ))}
              {bills.hasNextPage ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="mt-4"
                  disabled={bills.isFetchingNextPage}
                  onClick={() => void bills.fetchNextPage()}
                >
                  Load more
                </Button>
              ) : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
