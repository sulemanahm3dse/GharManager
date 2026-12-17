'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  MAX_ACTIVE_CUSTOM_REMINDERS_PER_MEMBER,
  MAX_CALENDAR_RANGE_DAYS,
  addMonths,
  startOfMonth,
  todayInTimezone,
  yearMonthOf,
  type DateOnly,
} from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { DateField } from '@/components/forms/date-field';
import { DateTimeField } from '@/components/forms/datetime-field';
import { SelectField } from '@/components/forms/select-field';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { routes } from '@/config/routes';
import { errorText } from '@/lib/api/errors';
import { formatDateDisplay } from '@/lib/format/date';
import { formatMoneyDisplay } from '@/lib/format/money';
import { useHousehold } from '@/features/households/api/households';
import {
  type CalendarEventDto,
  useCalendar,
  useCancelReminder,
  useCreateReminder,
  useReminders,
} from '../api/calendar';

type Props = { householdId: string };

function eventHref(householdId: string, e: CalendarEventDto): string | null {
  switch (e.type) {
    case 'BILL_DUE':
      return routes.utilityBill(householdId, e.entityId);
    case 'MAINTENANCE_DUE':
      return routes.maintenanceTask(householdId, e.entityId);
    case 'SHOPPING_PLANNED':
      return routes.shoppingList(householdId, e.entityId);
    case 'RECURRING_PLANNED':
      return routes.recurring(householdId);
    default:
      return null;
  }
}

function typeLabel(type: CalendarEventDto['type']) {
  switch (type) {
    case 'BILL_DUE':
      return 'Bill';
    case 'RECURRING_PLANNED':
      return 'Recurring';
    case 'MAINTENANCE_DUE':
      return 'Maintenance';
    case 'SHOPPING_PLANNED':
      return 'Shopping';
    case 'REMINDER':
      return 'Reminder';
  }
}

function addDaysStr(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function CalendarScreen({ householdId }: Props) {
  const { data: hh } = useHousehold(householdId);
  const today = todayInTimezone(new Date(), hh?.timezone);
  const [from, setFrom] = useState<string>(today);
  const [to, setTo] = useState<string>(addDaysStr(today, 13));
  const rangeDays =
    Math.round(
      (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / (24 * 60 * 60 * 1000),
    ) + 1;
  const rangeOk = from <= to && rangeDays <= MAX_CALENDAR_RANGE_DAYS;

  const calendar = useCalendar(householdId, from, to, rangeOk);
  const reminders = useReminders(householdId, 'CUSTOM');
  const create = useCreateReminder(householdId);
  const cancel = useCancelReminder(householdId);

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [fireLocal, setFireLocal] = useState('');
  const [recurring, setRecurring] = useState(false);
  const [every, setEvery] = useState('1');
  const [unit, setUnit] = useState<'DAY' | 'WEEK' | 'MONTH' | 'YEAR'>('WEEK');
  const [error, setError] = useState<string | null>(null);

  const customCount = reminders.data?.meta.customCount ?? 0;
  const customLimit = reminders.data?.meta.customLimit ?? MAX_ACTIVE_CUSTOM_REMINDERS_PER_MEMBER;
  const atLimit = customCount >= customLimit;

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarEventDto[]>();
    for (const e of calendar.data?.data ?? []) {
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [calendar.data?.data]);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim() || !fireLocal) {
      setError('Title and date/time are required.');
      return;
    }
    // Treat datetime-local as Asia/Karachi wall time → ISO with +05:00
    const fireAt = new Date(`${fireLocal}:00+05:00`).toISOString();
    try {
      await create.mutateAsync({
        title: title.trim(),
        body: body.trim() || undefined,
        fireAt,
        audience: 'HOUSEHOLD',
        ...(recurring
          ? { recurrence: { unit, every: Number(every) || 1 } }
          : {}),
      });
      setShowCreate(false);
      setTitle('');
      setBody('');
      setFireLocal('');
      setRecurring(false);
    } catch (err) {
      setError(errorText(err, 'Could not create reminder.'));
    }
  }

  if (calendar.isError) {
    return <ErrorState body={errorText(calendar.error, 'Could not load calendar.')} />;
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="Calendar" description="Bills, tasks, shopping, and reminders" />
        <Button type="button" onClick={() => setShowCreate((v) => !v)} disabled={atLimit}>
          Add reminder
        </Button>
      </div>

      {atLimit ? (
        <p className="text-sm text-warning">
          Custom reminder limit reached ({customLimit}). Cancel one before adding another.
        </p>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1 block text-sm text-muted-foreground">From</label>
          <DateField value={from} onChange={setFrom} />
        </div>
        <div>
          <label className="mb-1 block text-sm text-muted-foreground">To</label>
          <DateField value={to} onChange={setTo} />
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setFrom(today);
            setTo(addDaysStr(today, 13));
          }}
        >
          Next 2 weeks
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            const month = yearMonthOf(today as DateOnly);
            setFrom(startOfMonth(month));
            const next = addMonths(month, 1);
            setTo(addDaysStr(startOfMonth(next), -1));
          }}
        >
          This month
        </Button>
      </div>

      {!rangeOk ? (
        <p className="text-sm text-danger">
          Choose a range of at most {MAX_CALENDAR_RANGE_DAYS} days with From ≤ To.
        </p>
      ) : null}

      {showCreate ? (
        <form onSubmit={onCreate} className="space-y-3 border-b border-border pb-6">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title"
            maxLength={100}
            required
          />
          <Input
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Notes (optional)"
            maxLength={500}
          />
          <div>
            <label className="mb-1 block text-sm text-muted-foreground">When (Karachi time)</label>
            <DateTimeField value={fireLocal} onChange={setFireLocal} />
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Checkbox
              id="cal-recurring"
              checked={recurring}
              onCheckedChange={(v) => setRecurring(v === true)}
            />
            <Label htmlFor="cal-recurring">Recurring</Label>
          </div>
          {recurring ? (
            <div className="flex flex-wrap gap-2">
              <Input
                value={every}
                onChange={(e) => setEvery(e.target.value)}
                className="w-20"
                inputMode="numeric"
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

      {calendar.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : byDate.length === 0 ? (
        <EmptyState title="Nothing in this range" body="Try a wider date range or add a reminder." />
      ) : (
        <div className="space-y-6">
          {byDate.map(([date, events]) => (
            <section key={date}>
              <h2 className="mb-2 font-display text-lg">{formatDateDisplay(date)}</h2>
              <ul className="space-y-2">
                {events.map((ev) => {
                  const href = eventHref(householdId, ev);
                  const row = (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2">
                      <div>
                        <p className="font-medium">
                          {ev.title}
                          {ev.isOverdue ? (
                            <span className="ml-2 text-sm font-normal text-danger">Overdue</span>
                          ) : null}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {typeLabel(ev.type)}
                          {ev.amount ? ` · ${formatMoneyDisplay(ev.amount)}` : ''}
                        </p>
                      </div>
                      {ev.type === 'REMINDER' ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={cancel.isPending}
                          onClick={() =>
                            void cancel
                              .mutateAsync(ev.entityId)
                              .catch((err: unknown) =>
                                setError(errorText(err, 'Could not cancel.')),
                              )
                          }
                        >
                          Cancel
                        </Button>
                      ) : null}
                    </div>
                  );
                  return (
                    <li key={`${ev.type}-${ev.entityId}-${ev.date}`}>
                      {href ? (
                        <Link href={href} className="block hover:bg-muted/40">
                          {row}
                        </Link>
                      ) : (
                        row
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {(reminders.data?.data.filter((r) => r.status === 'ACTIVE').length ?? 0) > 0 ? (
        <section className="space-y-2 border-t border-border pt-6">
          <h2 className="font-display text-xl">Your custom reminders</h2>
          <p className="text-sm text-muted-foreground">
            {customCount} of {customLimit} active
          </p>
          <ul className="space-y-2">
            {reminders.data!.data
              .filter((r) => r.status === 'ACTIVE')
              .map((r) => (
                <li
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2"
                >
                  <div>
                    <p className="font-medium">{r.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {new Date(r.fireAt).toLocaleString()}
                      {r.recurrence
                        ? ` · every ${r.recurrence.every} ${r.recurrence.unit.toLowerCase()}`
                        : ''}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={cancel.isPending}
                    onClick={() =>
                      void cancel
                        .mutateAsync(r.id)
                        .catch((err: unknown) => setError(errorText(err, 'Could not cancel.')))
                    }
                  >
                    Cancel
                  </Button>
                </li>
              ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
