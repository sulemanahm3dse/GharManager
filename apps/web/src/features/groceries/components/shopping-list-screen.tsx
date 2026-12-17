'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  type DateOnly,
  MAX_SHOPPING_LIST_ITEMS,
  normalizeItemName,
  todayInTimezone,
} from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorState } from '@/components/feedback/error-state';
import { ChoiceChips } from '@/components/forms/choice-chips';
import { DateField } from '@/components/forms/date-field';
import { MoneyInput } from '@/components/forms/money-input';
import { routes } from '@/config/routes';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { ApiError, errorText } from '@/lib/api/errors';
import { formatMoneyDisplay } from '@/lib/format/money';
import { useHousehold } from '@/features/households/api/households';
import { useMembers } from '@/features/members/api/members';
import { usePaymentMethods } from '@/features/catalog/api/catalog';
import {
  type CompleteTripResult,
  type ShoppingListItemDto,
  useAddShoppingListItems,
  useArchiveShoppingList,
  useCompleteShoppingList,
  useDeleteShoppingList,
  useRemoveShoppingListItem,
  useReopenShoppingList,
  useShoppingList,
  useUpdateShoppingListItem,
} from '../api/groceries';

type Props = { householdId: string; listId: string };

function duplicateNames(items: ShoppingListItemDto[]): Set<string> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = normalizeItemName(item.name);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([k]) => k));
}

export function ShoppingListScreen({ householdId, listId }: Props) {
  const router = useRouter();
  const { data: hh } = useHousehold(householdId);
  const list = useShoppingList(householdId, listId);
  const methods = usePaymentMethods(householdId);
  const members = useMembers(householdId);
  const addItems = useAddShoppingListItems(householdId, listId);
  const updateItem = useUpdateShoppingListItem(householdId, listId);
  const removeItem = useRemoveShoppingListItem(householdId, listId);
  const complete = useCompleteShoppingList(householdId, listId);
  const reopen = useReopenShoppingList(householdId, listId);
  const archive = useArchiveShoppingList(householdId, listId);
  const removeList = useDeleteShoppingList(householdId);
  const { key: idempotencyKey, rotate } = useIdempotencyKey();

  const [itemName, setItemName] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [itemUnit, setItemUnit] = useState('');
  const [itemEst, setItemEst] = useState('');
  const [itemError, setItemError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});

  const [showComplete, setShowComplete] = useState(false);
  const [totalAmount, setTotalAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [paidByMemberId, setPaidByMemberId] = useState('');
  const [carryOver, setCarryOver] = useState(false);
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const [completeResult, setCompleteResult] = useState<CompleteTripResult | null>(null);

  const [reopenReason, setReopenReason] = useState('');
  const [showReopen, setShowReopen] = useState(false);

  const today = todayInTimezone(new Date(), hh?.timezone);
  const canManage = hh?.role === 'OWNER' || hh?.role === 'ADMIN';
  const data = list.data;
  const isOpen = data?.status === 'OPEN';
  const purchasedCount = data?.purchasedCount ?? 0;
  const duplicates = useMemo(
    () => (data?.items ? duplicateNames(data.items) : new Set<string>()),
    [data?.items],
  );

  async function onAddItem(e: React.FormEvent) {
    e.preventDefault();
    setItemError(null);
    if (!itemName.trim()) {
      setItemError('Enter an item name.');
      return;
    }
    try {
      await addItems.mutateAsync({
        items: [
          {
            name: itemName.trim(),
            quantity: itemQty || '1',
            unit: itemUnit.trim() || undefined,
            estimatedPrice: itemEst || undefined,
          },
        ],
      });
      setItemName('');
      setItemQty('1');
      setItemUnit('');
      setItemEst('');
    } catch (err) {
      setItemError(errorText(err, 'Could not add item.'));
    }
  }

  async function setPurchased(item: ShoppingListItemDto, isPurchased: boolean) {
    setActionError(null);
    try {
      const price = priceDrafts[item.id];
      await updateItem.mutateAsync({
        itemId: item.id,
        body: {
          isPurchased,
          ...(isPurchased && price ? { actualPrice: price } : {}),
        },
      });
    } catch (err) {
      setActionError(errorText(err, 'Could not update item.'));
    }
  }

  async function savePrice(item: ShoppingListItemDto) {
    setActionError(null);
    const price = priceDrafts[item.id];
    if (price === undefined) return;
    try {
      await updateItem.mutateAsync({
        itemId: item.id,
        body: {
          isPurchased: true,
          actualPrice: price === '' ? null : price,
        },
      });
    } catch (err) {
      setActionError(errorText(err, 'Could not save price.'));
    }
  }

  async function onComplete(options: { confirmDuplicate?: boolean } = {}) {
    setActionError(null);
    try {
      const result = await complete.mutateAsync({
        idempotencyKey,
        body: {
          totalAmount: totalAmount || undefined,
          expenseDate: expenseDate ? (expenseDate as DateOnly) : undefined,
          paymentMethodId: paymentMethodId || undefined,
          paidByMemberId: paidByMemberId || undefined,
          carryOverUnpurchased: carryOver,
          ...(options.confirmDuplicate || confirmDuplicate
            ? { confirmDuplicate: true }
            : {}),
        },
      });
      rotate();
      setConfirmDuplicate(false);
      setShowComplete(false);
      setCompleteResult(result);
      await list.refetch();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'POSSIBLE_DUPLICATE_EXPENSE') {
        setConfirmDuplicate(true);
        setActionError(errorText(err, 'A similar grocery expense may already exist.'));
        return;
      }
      setActionError(errorText(err, 'Could not complete trip.'));
      rotate();
    }
  }

  async function onReopen() {
    setActionError(null);
    if (reopenReason.trim().length < 3) {
      setActionError('Enter a reason (at least 3 characters).');
      return;
    }
    try {
      await reopen.mutateAsync({ reason: reopenReason.trim() });
      setShowReopen(false);
      setReopenReason('');
      setCompleteResult(null);
    } catch (err) {
      setActionError(errorText(err, 'Could not reopen list.'));
    }
  }

  if (list.isError) {
    return <ErrorState body={errorText(list.error, 'Could not load list.')} />;
  }
  if (list.isLoading || !data) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }

  const activeMethods = (methods.data?.data ?? []).filter((m) => m.isActive && !m.archived);
  const needsReceiptTotal =
    purchasedCount > 0 &&
    data.items.filter((i) => i.isPurchased && i.actualPrice == null).length ===
      data.items.filter((i) => i.isPurchased).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title={data.name}
          description={`${statusLabel(data.status)} · ${data.purchasedCount}/${data.itemCount} bought`}
        />
        <Link href={routes.groceries(householdId)} className="text-sm text-muted-foreground">
          All lists
        </Link>
      </div>

      <div className="flex flex-wrap gap-4 text-sm">
        <span>Estimated {formatMoneyDisplay(data.estimatedTotal)}</span>
        <span>Actual {formatMoneyDisplay(data.actualTotal)}</span>
        <span>Remaining est. {formatMoneyDisplay(data.remainingEstimated)}</span>
        {data.missingEstimateCount > 0 ? (
          <span className="text-muted-foreground">
            {data.missingEstimateCount} item{data.missingEstimateCount === 1 ? '' : 's'} without
            estimate
          </span>
        ) : null}
      </div>

      {actionError ? <p className="text-sm text-danger">{actionError}</p> : null}

      {completeResult ? (
        <div className="space-y-2 border border-border p-4">
          <p className="font-medium">Trip recorded</p>
          <p className="text-sm">
            Item sum {formatMoneyDisplay(completeResult.itemSum)} · Receipt difference{' '}
            {formatMoneyDisplay(completeResult.difference)}
          </p>
          <Link
            href={routes.expense(householdId, completeResult.expense.id)}
            className="text-sm text-primary underline"
          >
            View expense ({formatMoneyDisplay(completeResult.expense.amount)})
          </Link>
          {completeResult.carriedOverListId ? (
            <p className="text-sm">
              <Link
                href={routes.shoppingList(householdId, completeResult.carriedOverListId)}
                className="text-primary underline"
              >
                Open carried-over list
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}

      {data.expenseId && data.status === 'COMPLETED' && !completeResult ? (
        <p className="text-sm">
          Linked expense:{' '}
          <Link
            href={routes.expense(householdId, data.expenseId)}
            className="text-primary underline"
          >
            view
          </Link>
        </p>
      ) : null}

      {isOpen ? (
        <form onSubmit={onAddItem} className="grid gap-2 sm:grid-cols-4">
          <Input
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            placeholder="Item"
            maxLength={80}
            className="sm:col-span-2"
          />
          <Input
            value={itemQty}
            onChange={(e) => setItemQty(e.target.value)}
            placeholder="Qty"
          />
          <Input
            value={itemUnit}
            onChange={(e) => setItemUnit(e.target.value)}
            placeholder="Unit"
            maxLength={20}
          />
          <MoneyInput value={itemEst} onChange={setItemEst} placeholder="Estimate" />
          <Button
            type="submit"
            disabled={addItems.isPending || data.itemCount >= MAX_SHOPPING_LIST_ITEMS}
          >
            Add item
          </Button>
          {itemError ? <p className="text-sm text-danger sm:col-span-4">{itemError}</p> : null}
          {data.itemCount >= MAX_SHOPPING_LIST_ITEMS ? (
            <p className="text-sm text-warning sm:col-span-4">Item limit reached ({MAX_SHOPPING_LIST_ITEMS}).</p>
          ) : null}
        </form>
      ) : null}

      <ul className="space-y-3">
        {data.items.map((item) => {
          const isDup = duplicates.has(normalizeItemName(item.name));
          const draft =
            priceDrafts[item.id] ?? (item.actualPrice != null ? item.actualPrice : '');
          return (
            <li
              key={item.id}
              className="flex flex-wrap items-start justify-between gap-3 border-b border-border py-3"
            >
              <div className="min-w-0 flex-1">
                <label className="flex items-start gap-3">
                  <Checkbox
                    className="mt-1"
                    checked={item.isPurchased}
                    disabled={!isOpen || updateItem.isPending}
                    onCheckedChange={(v) => void setPurchased(item, v === true)}
                  />
                  <span>
                    <span className={item.isPurchased ? 'line-through opacity-70' : ''}>
                      {item.name}
                    </span>
                    <span className="ml-2 text-sm text-muted-foreground">
                      {item.quantity}
                      {item.unit ? ` ${item.unit}` : ''}
                      {item.estimatedPrice
                        ? ` · est ${formatMoneyDisplay(item.estimatedPrice)}`
                        : ''}
                    </span>
                    {isDup ? (
                      <span className="ml-2 text-sm text-warning">Duplicate name</span>
                    ) : null}
                  </span>
                </label>
                {isOpen && item.isPurchased ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 pl-7">
                    <MoneyInput
                      value={draft}
                      onChange={(v) => setPriceDrafts((d) => ({ ...d, [item.id]: v }))}
                      placeholder="Actual (line total)"
                      className="max-w-[10rem]"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={updateItem.isPending}
                      onClick={() => void savePrice(item)}
                    >
                      Save price
                    </Button>
                  </div>
                ) : null}
                {!isOpen && item.actualPrice != null && item.isPurchased ? (
                  <p className="mt-1 pl-7 text-sm text-muted-foreground">
                    Paid {formatMoneyDisplay(item.actualPrice)}
                  </p>
                ) : null}
              </div>
              {isOpen ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={removeItem.isPending}
                  onClick={() =>
                    void removeItem
                      .mutateAsync(item.id)
                      .catch((err: unknown) =>
                        setActionError(errorText(err, 'Could not remove item.')),
                      )
                  }
                >
                  Remove
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>

      {isOpen ? (
        <section className="space-y-4 border-t border-border pt-6">
          {!showComplete ? (
            <Button
              type="button"
              disabled={purchasedCount < 1}
              onClick={() => {
                setShowComplete(true);
                setExpenseDate(today);
                setActionError(null);
              }}
            >
              Finish shopping
            </Button>
          ) : (
            <div className="space-y-3">
              <h2 className="font-display text-xl">Complete trip</h2>
              {needsReceiptTotal ? (
                <p className="text-sm text-warning">
                  Purchased items have no prices — enter the receipt total.
                </p>
              ) : null}
              <div>
                <label className="mb-1 block text-sm text-muted-foreground">
                  Receipt total (optional override)
                </label>
                <MoneyInput value={totalAmount} onChange={setTotalAmount} placeholder="Receipt total" />
              </div>
              <div>
                <label className="mb-1 block text-sm text-muted-foreground">Expense date</label>
                <DateField value={expenseDate || today} onChange={setExpenseDate} />
              </div>
              {activeMethods.length > 0 ? (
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
              {(members.data?.data.length ?? 0) > 0 ? (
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
              <div className="flex items-center gap-2 text-sm">
                <Checkbox
                  id="carry-over"
                  checked={carryOver}
                  onCheckedChange={(v) => setCarryOver(v === true)}
                />
                <Label htmlFor="carry-over" className="font-normal">
                  Carry over unpurchased items to a new list
                </Label>
              </div>
              {confirmDuplicate ? (
                <p className="text-sm text-warning">
                  A similar grocery expense may already exist. Confirm to save anyway.
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={complete.isPending}
                  onClick={() => void onComplete({ confirmDuplicate })}
                >
                  {confirmDuplicate ? 'Confirm & save expense' : 'Record expense'}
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

      <section className="flex flex-wrap gap-2 border-t border-border pt-6">
        {data.status === 'COMPLETED' && canManage ? (
          !showReopen ? (
            <Button type="button" variant="outline" onClick={() => setShowReopen(true)}>
              Reopen list
            </Button>
          ) : (
            <div className="w-full space-y-2">
              <Input
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="Reason for reopening"
                maxLength={300}
              />
              <div className="flex gap-2">
                <Button type="button" disabled={reopen.isPending} onClick={() => void onReopen()}>
                  Confirm reopen
                </Button>
                <Button type="button" variant="ghost" onClick={() => setShowReopen(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )
        ) : null}

        {data.status !== 'ARCHIVED' ? (
          <Button
            type="button"
            variant="outline"
            disabled={archive.isPending}
            onClick={() =>
              void archive
                .mutateAsync()
                .then(() => router.push(routes.groceries(householdId)))
                .catch((err: unknown) => setActionError(errorText(err, 'Could not archive.')))
            }
          >
            Archive
          </Button>
        ) : null}

        {isOpen ? (
          <Button
            type="button"
            variant="ghost"
            disabled={removeList.isPending}
            onClick={() =>
              void removeList
                .mutateAsync(listId)
                .then(() => router.push(routes.groceries(householdId)))
                .catch((err: unknown) => setActionError(errorText(err, 'Could not delete.')))
            }
          >
            Delete list
          </Button>
        ) : null}
      </section>
    </div>
  );
}

function statusLabel(status: string) {
  switch (status) {
    case 'OPEN':
      return 'Open';
    case 'COMPLETED':
      return 'Completed';
    case 'ARCHIVED':
      return 'Archived';
    default:
      return status;
  }
}
