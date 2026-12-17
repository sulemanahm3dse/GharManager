'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PAYMENT_METHOD_TYPES, type PaymentMethodType, can } from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { SelectField } from '@/components/forms/select-field';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/feedback/empty-state';
import { errorText } from '@/lib/api/errors';
import { useHousehold } from '@/features/households/api/households';
import {
  useArchiveCategory,
  useArchivePaymentMethod,
  useCategories,
  useCreateCategory,
  useCreatePaymentMethod,
  usePaymentMethods,
  useUpdateCategory,
  useUpdatePaymentMethod,
} from '../api/catalog';

const TYPE_LABELS: Record<PaymentMethodType, string> = {
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank transfer',
  DEBIT_CARD: 'Debit card',
  CREDIT_CARD: 'Credit card',
  WALLET: 'Mobile wallet',
  OTHER: 'Other',
};

type RowProps = {
  name: string;
  meta: string;
  canManage: boolean;
  archived: boolean;
  onRename: (name: string) => Promise<unknown>;
  onArchive: () => Promise<unknown>;
};

function CatalogRow({ name, meta, canManage, archived, onRename, onArchive }: RowProps) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<unknown>) {
    setError(null);
    try {
      await work();
      setEditing(false);
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <div className="border-b border-border py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {editing ? (
          <form
            className="flex flex-1 flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => onRename(value.trim()));
            }}
          >
            <Input
              className="max-w-xs"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              maxLength={40}
              autoFocus
            />
            <Button type="submit" size="sm" disabled={!value.trim()}>
              Save
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <div>
            <p className={archived ? 'font-medium text-muted-foreground' : 'font-medium'}>{name}</p>
            <p className="text-sm text-muted-foreground">{meta}</p>
          </div>
        )}
        {canManage && !archived && !editing ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setValue(name);
                setEditing(true);
              }}
            >
              Rename
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => void run(onArchive)}>
              Archive
            </Button>
          </div>
        ) : null}
      </div>
      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
    </div>
  );
}

export function CatalogScreen({ householdId }: { householdId: string }) {
  const { data: hh } = useHousehold(householdId);
  const [showArchived, setShowArchived] = useState(false);
  const categories = useCategories(householdId, showArchived);
  const methods = usePaymentMethods(householdId, showArchived);
  const createCategory = useCreateCategory(householdId);
  const updateCategory = useUpdateCategory(householdId);
  const archiveCategory = useArchiveCategory(householdId);
  const createMethod = useCreatePaymentMethod(householdId);
  const updateMethod = useUpdatePaymentMethod(householdId);
  const archiveMethod = useArchivePaymentMethod(householdId);

  const [categoryName, setCategoryName] = useState('');
  const [methodName, setMethodName] = useState('');
  const [methodType, setMethodType] = useState<PaymentMethodType>('CASH');
  const [error, setError] = useState<string | null>(null);

  if (!hh) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const canManage = can(hh.role, 'household.update');

  async function submit(work: () => Promise<unknown>, reset: () => void) {
    setError(null);
    try {
      await work();
      reset();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <div className="space-y-10">
      <PageHeader
        title="Categories & payment methods"
        description="The lists you pick from when recording an expense."
      />
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <Link
          href={`/h/${householdId}/settings`}
          className="min-h-11 inline-flex items-center text-muted-foreground hover:text-foreground"
        >
          ← Back to settings
        </Link>
        <div className="flex items-center gap-2">
          <Checkbox
            id="show-archived"
            checked={showArchived}
            onCheckedChange={(v) => setShowArchived(v === true)}
          />
          <Label htmlFor="show-archived">Show archived</Label>
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="font-display text-xl">Categories</h2>
        {categories.data ? (
          categories.data.data.length ? (
            <div>
              {categories.data.data.map((c) => (
                <CatalogRow
                  key={c.id}
                  name={c.name}
                  meta={[
                    c.systemKey ? 'Default' : 'Custom',
                    c.archived ? 'Archived' : c.isActive ? null : 'Inactive',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  canManage={canManage}
                  archived={c.archived}
                  onRename={(name) => updateCategory.mutateAsync({ categoryId: c.id, name })}
                  onArchive={() => archiveCategory.mutateAsync(c.id)}
                />
              ))}
            </div>
          ) : (
            <EmptyState title="No categories" body="Add a category to start recording expenses." />
          )
        ) : (
          <p className="text-sm text-muted-foreground">Loading categories…</p>
        )}
        {canManage ? (
          <form
            className="flex max-w-md flex-col gap-3 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(
                () => createCategory.mutateAsync({ name: categoryName.trim() }),
                () => setCategoryName(''),
              );
            }}
          >
            <Input
              placeholder="New category name"
              value={categoryName}
              onChange={(e) => setCategoryName(e.target.value)}
              maxLength={40}
            />
            <Button type="submit" disabled={!categoryName.trim() || createCategory.isPending}>
              Add category
            </Button>
          </form>
        ) : null}
      </section>

      <section className="space-y-4 border-t border-border pt-8">
        <h2 className="font-display text-xl">Payment methods</h2>
        {methods.data ? (
          methods.data.data.length ? (
            <div>
              {methods.data.data.map((m) => (
                <CatalogRow
                  key={m.id}
                  name={m.name}
                  meta={[TYPE_LABELS[m.type], m.archived ? 'Archived' : m.isActive ? null : 'Inactive']
                    .filter(Boolean)
                    .join(' · ')}
                  canManage={canManage}
                  archived={m.archived}
                  onRename={(name) => updateMethod.mutateAsync({ paymentMethodId: m.id, name })}
                  onArchive={() => archiveMethod.mutateAsync(m.id)}
                />
              ))}
            </div>
          ) : (
            <EmptyState title="No payment methods" body="Payment methods are optional on expenses." />
          )
        ) : (
          <p className="text-sm text-muted-foreground">Loading payment methods…</p>
        )}
        {canManage ? (
          <form
            className="flex max-w-xl flex-col gap-3 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(
                () => createMethod.mutateAsync({ name: methodName.trim(), type: methodType }),
                () => setMethodName(''),
              );
            }}
          >
            <Input
              placeholder="New payment method"
              value={methodName}
              onChange={(e) => setMethodName(e.target.value)}
              maxLength={40}
            />
            <SelectField
              value={methodType}
              onValueChange={(v) => setMethodType(v as PaymentMethodType)}
              items={PAYMENT_METHOD_TYPES.map((type) => ({
                value: type,
                label: TYPE_LABELS[type],
              }))}
            />
            <Button type="submit" disabled={!methodName.trim() || createMethod.isPending}>
              Add method
            </Button>
          </form>
        ) : null}
      </section>

      {!canManage ? (
        <p className="text-sm text-muted-foreground">Only admins can change these lists.</p>
      ) : null}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}
