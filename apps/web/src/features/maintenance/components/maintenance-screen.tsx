'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  type DateOnly,
  MAX_PENDING_MAINTENANCE_TASKS,
  type MaintenanceTaskStatus,
  todayInTimezone,
} from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { DateField } from '@/components/forms/date-field';
import { MoneyInput } from '@/components/forms/money-input';
import { SelectField } from '@/components/forms/select-field';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { routes } from '@/config/routes';
import { errorText } from '@/lib/api/errors';
import { formatDateDisplay } from '@/lib/format/date';
import { formatMoneyDisplay } from '@/lib/format/money';
import { useHousehold } from '@/features/households/api/households';
import {
  useCreateMaintenanceTask,
  useMaintenanceSuggestions,
  useMaintenanceTasks,
  type MaintenanceTaskDto,
} from '../api/maintenance';

type Props = { householdId: string };
type Filter = 'PENDING' | 'OVERDUE' | 'DONE' | 'CANCELLED' | 'ALL';

function statusLabel(status: MaintenanceTaskStatus) {
  switch (status) {
    case 'PENDING':
      return 'Pending';
    case 'DONE':
      return 'Done';
    case 'CANCELLED':
      return 'Cancelled';
  }
}

function TaskRow({ householdId, task }: { householdId: string; task: MaintenanceTaskDto }) {
  return (
    <Link
      href={routes.maintenanceTask(householdId, task.id)}
      className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 hover:bg-muted/40"
    >
      <div>
        <p className="font-medium">
          {task.title}
          {task.isOverdue ? (
            <span className="ml-2 text-sm font-normal text-danger">Overdue</span>
          ) : null}
        </p>
        <p className="text-sm text-muted-foreground">
          {task.category} · {statusLabel(task.status)} · Due {formatDateDisplay(task.dueDate)}
          {task.nextDueIn != null && task.nextDueIn >= 0 && !task.isOverdue
            ? ` · in ${task.nextDueIn}d`
            : ''}
          {task.recurrence ? ` · every ${task.recurrence.every} ${task.recurrence.unit.toLowerCase()}` : ''}
        </p>
      </div>
      {task.estimatedCost ? (
        <p className="text-sm">Est. {formatMoneyDisplay(task.estimatedCost)}</p>
      ) : null}
    </Link>
  );
}

export function MaintenanceScreen({ householdId }: Props) {
  const router = useRouter();
  const { data: hh } = useHousehold(householdId);
  const [filter, setFilter] = useState<Filter>('PENDING');
  const listFilters =
    filter === 'OVERDUE'
      ? { overdue: true as const }
      : filter === 'ALL'
        ? {}
        : { status: filter as MaintenanceTaskStatus };

  const tasks = useMaintenanceTasks(householdId, listFilters);
  const suggestions = useMaintenanceSuggestions(householdId);
  const create = useCreateMaintenanceTask(householdId);

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [estimatedCost, setEstimatedCost] = useState('');
  const [recurring, setRecurring] = useState(false);
  const [every, setEvery] = useState('3');
  const [unit, setUnit] = useState<'DAY' | 'WEEK' | 'MONTH' | 'YEAR'>('MONTH');
  const [basis, setBasis] = useState<'FROM_COMPLETION' | 'FIXED'>('FROM_COMPLETION');
  const [error, setError] = useState<string | null>(null);

  const today = todayInTimezone(new Date(), hh?.timezone);
  const pendingCount = tasks.data?.meta.pendingCount ?? 0;
  const pendingLimit = tasks.data?.meta.pendingLimit ?? MAX_PENDING_MAINTENANCE_TASKS;
  const atLimit = pendingCount >= pendingLimit;

  function seedFromSuggestion(name: string) {
    setCategory(name === 'Other' ? '' : name);
    setTitle(name === 'Other' ? '' : name);
    setShowCreate(true);
    setDueDate(today);
  }

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (atLimit) {
      setError(`You already have ${pendingLimit} pending tasks.`);
      return;
    }
    if (!title.trim() || !category.trim() || !dueDate) {
      setError('Title, category, and due date are required.');
      return;
    }
    try {
      const created = await create.mutateAsync({
        title: title.trim(),
        category: category.trim(),
        dueDate: dueDate as DateOnly,
        estimatedCost: estimatedCost || undefined,
        ...(recurring
          ? {
              recurrence: {
                unit,
                every: Number(every) || 1,
                basis,
              },
            }
          : {}),
      });
      setShowCreate(false);
      setTitle('');
      setCategory('');
      setDueDate('');
      setEstimatedCost('');
      setRecurring(false);
      router.push(routes.maintenanceTask(householdId, created.id));
    } catch (err) {
      setError(errorText(err, 'Could not create task.'));
    }
  }

  if (tasks.isError) {
    return <ErrorState body={errorText(tasks.error, 'Could not load maintenance tasks.')} />;
  }

  const filters: Filter[] = ['PENDING', 'OVERDUE', 'DONE', 'CANCELLED', 'ALL'];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title="Maintenance"
          description={`${pendingCount} of ${pendingLimit} pending tasks`}
        />
        <Button type="button" onClick={() => setShowCreate((v) => !v)} disabled={atLimit}>
          New task
        </Button>
      </div>

      {atLimit ? (
        <p className="text-sm text-warning">
          Pending-task limit reached ({pendingLimit}). Complete or cancel a task before adding another.
        </p>
      ) : null}

      {(suggestions.data?.data.length ?? 0) > 0 ? (
        <div className="flex flex-wrap gap-2">
          {suggestions.data!.data.map((s) => (
            <Button
              key={s}
              type="button"
              size="sm"
              variant="outline"
              disabled={atLimit}
              onClick={() => seedFromSuggestion(s)}
            >
              {s}
            </Button>
          ))}
        </div>
      ) : null}

      {showCreate ? (
        <form onSubmit={onCreate} className="space-y-3 border-b border-border pb-6">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title"
            maxLength={80}
            required
          />
          <Input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Category"
            maxLength={30}
            required
          />
          <div>
            <label className="mb-1 block text-sm text-muted-foreground">Due date</label>
            <DateField value={dueDate || today} onChange={setDueDate} />
          </div>
          <MoneyInput value={estimatedCost} onChange={setEstimatedCost} placeholder="Estimated cost" />
          <div className="flex items-center gap-2 text-sm">
            <Checkbox
              id="maint-recurring"
              checked={recurring}
              onCheckedChange={(v) => setRecurring(v === true)}
            />
            <Label htmlFor="maint-recurring">Recurring</Label>
          </div>
          {recurring ? (
            <div className="flex flex-wrap gap-2">
              <Input
                value={every}
                onChange={(e) => setEvery(e.target.value)}
                className="w-20"
                inputMode="numeric"
                aria-label="Every"
              />
              <SelectField
                value={unit}
                onValueChange={(v) => setUnit(v as typeof unit)}
                items={[
                  { value: 'DAY', label: 'Day(s)' },
                  { value: 'WEEK', label: 'Week(s)' },
                  { value: 'MONTH', label: 'Month(s)' },
                  { value: 'YEAR', label: 'Year(s)' },
                ]}
              />
              <SelectField
                value={basis}
                onValueChange={(v) => setBasis(v as typeof basis)}
                items={[
                  { value: 'FROM_COMPLETION', label: 'From completion' },
                  { value: 'FIXED', label: 'Fixed calendar' },
                ]}
              />
            </div>
          ) : null}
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
            {f === 'ALL' ? 'All' : f === 'OVERDUE' ? 'Overdue' : statusLabel(f as MaintenanceTaskStatus)}
          </Button>
        ))}
      </div>

      {tasks.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (tasks.data?.data.length ?? 0) === 0 ? (
        <EmptyState title="No maintenance tasks" body="Add AC servicing, tank cleaning, and more." />
      ) : (
        <div>
          {tasks.data!.data.map((task) => (
            <TaskRow key={task.id} householdId={householdId} task={task} />
          ))}
        </div>
      )}
    </div>
  );
}
