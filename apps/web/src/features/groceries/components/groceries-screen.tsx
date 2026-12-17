'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  type DateOnly,
  MAX_OPEN_SHOPPING_LISTS,
  type ShoppingListStatus,
  todayInTimezone,
} from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { DateField } from '@/components/forms/date-field';
import { routes } from '@/config/routes';
import { errorText } from '@/lib/api/errors';
import { formatDateDisplay } from '@/lib/format/date';
import { formatMoneyDisplay } from '@/lib/format/money';
import { useHousehold } from '@/features/households/api/households';
import {
  useCreateShoppingList,
  useFrequentGroceryItems,
  useShoppingLists,
  type ShoppingListDto,
} from '../api/groceries';

type Props = { householdId: string };
type Filter = 'OPEN' | 'COMPLETED' | 'ARCHIVED' | 'ALL';

function statusLabel(status: ShoppingListStatus) {
  switch (status) {
    case 'OPEN':
      return 'Open';
    case 'COMPLETED':
      return 'Completed';
    case 'ARCHIVED':
      return 'Archived';
  }
}

function ListRow({ householdId, list }: { householdId: string; list: ShoppingListDto }) {
  return (
    <Link
      href={routes.shoppingList(householdId, list.id)}
      className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 hover:bg-muted/40"
    >
      <div>
        <p className="font-medium">{list.name}</p>
        <p className="text-sm text-muted-foreground">
          {statusLabel(list.status)} · {list.purchasedCount}/{list.itemCount} bought
          {list.plannedFor ? ` · Planned ${formatDateDisplay(list.plannedFor)}` : ''}
        </p>
      </div>
      <div className="text-right text-sm">
        <p>Est. {formatMoneyDisplay(list.estimatedTotal)}</p>
        {list.status !== 'OPEN' ? (
          <p className="text-muted-foreground">Actual {formatMoneyDisplay(list.actualTotal)}</p>
        ) : null}
      </div>
    </Link>
  );
}

export function GroceriesScreen({ householdId }: Props) {
  const router = useRouter();
  const { data: hh } = useHousehold(householdId);
  const [filter, setFilter] = useState<Filter>('OPEN');
  const status = filter === 'ALL' ? undefined : filter;
  const lists = useShoppingLists(householdId, status);
  const frequent = useFrequentGroceryItems(householdId);
  const create = useCreateShoppingList(householdId);

  const [name, setName] = useState('');
  const [plannedFor, setPlannedFor] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const today = todayInTimezone(new Date(), hh?.timezone);
  const openCount = lists.data?.meta.openCount ?? 0;
  const openLimit = lists.data?.meta.openLimit ?? MAX_OPEN_SHOPPING_LISTS;
  const atLimit = openCount >= openLimit;

  const filters: Filter[] = useMemo(() => ['OPEN', 'COMPLETED', 'ARCHIVED', 'ALL'], []);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (atLimit) {
      setError(`You already have ${openLimit} open lists.`);
      return;
    }
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a list name.');
      return;
    }
    try {
      const created = await create.mutateAsync({
        name: trimmed,
        plannedFor: plannedFor ? (plannedFor as DateOnly) : undefined,
      });
      setName('');
      setPlannedFor('');
      setShowCreate(false);
      router.push(routes.shoppingList(householdId, created.id));
    } catch (err) {
      setError(errorText(err, 'Could not create list.'));
    }
  }

  async function addFrequent(item: { name: string; quantity: string; unit: string | null }) {
    setError(null);
    if (atLimit) {
      setError(`You already have ${openLimit} open lists.`);
      return;
    }
    try {
      const created = await create.mutateAsync({
        name: `${item.name} list`,
        items: [
          {
            name: item.name,
            quantity: item.quantity,
            unit: item.unit ?? undefined,
          },
        ],
      });
      router.push(routes.shoppingList(householdId, created.id));
    } catch (err) {
      setError(errorText(err, 'Could not create list.'));
    }
  }

  if (lists.isError) {
    return <ErrorState body={errorText(lists.error, 'Could not load shopping lists.')} />;
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title="Groceries"
          description={`${openCount} of ${openLimit} open lists`}
        />
        <Button type="button" onClick={() => setShowCreate((v) => !v)} disabled={atLimit}>
          New list
        </Button>
      </div>

      {atLimit ? (
        <p className="text-sm text-warning">
          Open-list limit reached ({openLimit}). Complete or archive a list before creating another.
        </p>
      ) : null}

      {showCreate ? (
        <form onSubmit={onCreate} className="space-y-3 border-b border-border pb-6">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="List name"
            maxLength={60}
            required
          />
          <div>
            <label className="mb-1 block text-sm text-muted-foreground">
              Planned for (optional)
            </label>
            <DateField value={plannedFor} onChange={setPlannedFor} />
            <p className="mt-1 text-xs text-muted-foreground">Today or later (from {today})</p>
          </div>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <div className="flex gap-2">
            <Button type="submit" disabled={create.isPending}>
              Create
            </Button>
            <Button type="button" variant="ghost" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <Button
            key={f}
            type="button"
            size="sm"
            variant={filter === f ? 'default' : 'outline'}
            onClick={() => setFilter(f)}
          >
            {f === 'ALL' ? 'All' : statusLabel(f)}
          </Button>
        ))}
      </div>

      {lists.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (lists.data?.data.length ?? 0) === 0 ? (
        <EmptyState title="No shopping lists" body="Create a list before you head to the shop." />
      ) : (
        <div>
          {lists.data!.data.map((list) => (
            <ListRow key={list.id} householdId={householdId} list={list} />
          ))}
        </div>
      )}

      {(frequent.data?.data.length ?? 0) > 0 ? (
        <section className="space-y-3">
          <h2 className="font-display text-xl">Frequent items</h2>
          <p className="text-sm text-muted-foreground">
            Bought on at least two completed trips in the last 180 days.
          </p>
          <ul className="space-y-2">
            {frequent.data!.data.slice(0, 12).map((item) => (
              <li
                key={item.normalizedName}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2"
              >
                <span>
                  {item.name}
                  <span className="ml-2 text-sm text-muted-foreground">
                    ×{item.quantity}
                    {item.unit ? ` ${item.unit}` : ''} · {item.listCount} lists
                  </span>
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={atLimit || create.isPending}
                  onClick={() => void addFrequent(item)}
                >
                  New list
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
