'use client';

import { useState } from 'react';
import { can, isMoneyString, isPositiveMoney, todayInTimezone } from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/feedback/empty-state';
import { DateField } from '@/components/forms/date-field';
import { MoneyInput } from '@/components/forms/money-input';
import { SelectField } from '@/components/forms/select-field';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { errorText } from '@/lib/api/errors';
import { formatDateDisplay } from '@/lib/format/date';
import { formatMoneyDisplay } from '@/lib/format/money';
import { useHousehold } from '@/features/households/api/households';
import { useCategories } from '@/features/catalog/api/catalog';
import {
  type RecurringRuleDto,
  type RuleStatusAction,
  useChangeRuleStatus,
  useCreateRecurringRule,
  usePlannedOccurrences,
  useRecurringRules,
} from '../api/recurring';
import { OccurrenceList } from './occurrence-list';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function scheduleText(rule: RecurringRuleDto): string {
  const every = rule.intervalCount > 1 ? `Every ${rule.intervalCount} ` : 'Every ';
  if (rule.frequency === 'WEEKLY') {
    const day = rule.weekday !== null ? ` on ${WEEKDAYS[rule.weekday] ?? ''}` : '';
    return `${every}${rule.intervalCount > 1 ? 'weeks' : 'week'}${day}`;
  }
  if (rule.frequency === 'MONTHLY') {
    const day = rule.dayOfMonth !== null ? ` on day ${rule.dayOfMonth}` : '';
    return `${every}${rule.intervalCount > 1 ? 'months' : 'month'}${day}`;
  }
  return `${every}${rule.intervalCount > 1 ? 'years' : 'year'} from ${formatDateDisplay(rule.startDate)}`;
}

function CreateRuleForm({ householdId, today }: { householdId: string; today: string }) {
  const categories = useCategories(householdId);
  const create = useCreateRecurringRule(householdId);
  const { key, rotate } = useIdempotencyKey();
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [dayOfMonth, setDayOfMonth] = useState(String(Number(today.slice(8, 10))));
  const [startDate, setStartDate] = useState(today);
  const [autoConfirm, setAutoConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const active = (categories.data?.data ?? []).filter((c) => c.isActive && !c.archived);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const day = Number(dayOfMonth);
    if (!name.trim()) return setError('Give the rule a name.');
    if (!categoryId) return setError('Pick a category.');
    if (!isMoneyString(amount) || !isPositiveMoney(amount)) {
      return setError('Enter an amount greater than zero.');
    }
    if (!Number.isInteger(day) || day < 1 || day > 31) return setError('Day must be 1 to 31.');
    try {
      await create.mutateAsync({
        idempotencyKey: key,
        body: {
          name: name.trim(),
          categoryId,
          amount,
          frequency: 'MONTHLY',
          dayOfMonth: day,
          startDate,
          autoConfirm,
        },
      });
      rotate();
      setName('');
      setAmount('');
      setMessage('Recurring expense added');
    } catch (err) {
      setError(errorText(err, 'Could not add recurring expense.'));
    }
  }

  return (
    <form className="max-w-md space-y-4" onSubmit={onSubmit}>
      <label className="block space-y-2 text-sm">
        <span>Name</span>
        <Input
          value={name}
          maxLength={60}
          placeholder="e.g. Rent, Maid salary"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="block space-y-2 text-sm">
        <span>Category</span>
        <SelectField
          className="w-full"
          value={categoryId}
          onValueChange={setCategoryId}
          emptyLabel="Select category"
          items={active.map((c) => ({ value: c.id, label: c.name }))}
        />
      </label>
      <label className="block space-y-2 text-sm">
        <span>Amount each month (PKR)</span>
        <MoneyInput value={amount} onChange={setAmount} placeholder="0.00" />
      </label>
      <div className="flex gap-3">
        <label className="block flex-1 space-y-2 text-sm">
          <span>Day of month</span>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={31}
            value={dayOfMonth}
            onChange={(e) => setDayOfMonth(e.target.value)}
          />
        </label>
        <label className="block flex-1 space-y-2 text-sm">
          <span>Starting</span>
          <DateField value={startDate} onChange={setStartDate} />
        </label>
      </div>
      <div className="flex items-center gap-2 text-sm">
        <Checkbox
          id="auto-confirm"
          checked={autoConfirm}
          onCheckedChange={(v) => setAutoConfirm(v === true)}
        />
        <Label htmlFor="auto-confirm">
          Record automatically on the due date (no confirmation)
        </Label>
      </div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      {message ? <p className="text-sm text-success">{message}</p> : null}
      <Button type="submit" disabled={create.isPending}>
        Add monthly expense
      </Button>
    </form>
  );
}

export function RecurringScreen({ householdId }: { householdId: string }) {
  const { data: hh } = useHousehold(householdId);
  const rules = useRecurringRules(householdId);
  const planned = usePlannedOccurrences(householdId);
  const changeStatus = useChangeRuleStatus(householdId);
  const [error, setError] = useState<string | null>(null);

  if (!hh) return <p className="text-sm text-muted-foreground">Loading…</p>;

  const today = todayInTimezone(new Date(), hh.timezone);
  const canManage = can(hh.role, 'budgets.manage');

  function change(ruleId: string, action: RuleStatusAction) {
    setError(null);
    changeStatus
      .mutateAsync({ ruleId, action })
      .catch((err: unknown) => setError(errorText(err, 'Could not update the rule.')));
  }

  return (
    <div className="space-y-10">
      <PageHeader
        title="Recurring expenses"
        description="Rent, salaries, fees: confirm each one when it is actually paid."
      />

      <section className="space-y-4">
        <h2 className="font-display text-xl">Needs confirmation</h2>
        {planned.data ? (
          planned.data.data.length ? (
            <OccurrenceList householdId={householdId} occurrences={planned.data.data} today={today} />
          ) : (
            <EmptyState title="All caught up" body="Nothing is waiting to be confirmed." />
          )
        ) : (
          <p className="text-sm text-muted-foreground">Loading…</p>
        )}
      </section>

      <section className="space-y-4 border-t border-border pt-8">
        <h2 className="font-display text-xl">Rules</h2>
        {rules.data ? (
          rules.data.data.length ? (
            <div>
              {rules.data.data.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3"
                >
                  <div>
                    <p className="font-medium">
                      {r.name} · {formatMoneyDisplay(r.amount)}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {r.category.name} · {scheduleText(r)}
                      {r.status !== 'ACTIVE' ? ` · ${r.status.toLowerCase()}` : ''}
                      {r.status === 'ACTIVE' && r.nextOccurrences[0]
                        ? ` · next ${formatDateDisplay(r.nextOccurrences[0].scheduledDate)}`
                        : ''}
                      {r.autoConfirm ? ' · automatic' : ''}
                    </p>
                  </div>
                  {canManage && r.status !== 'ENDED' ? (
                    <div className="flex flex-wrap gap-2">
                      {r.status === 'ACTIVE' ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={changeStatus.isPending}
                          onClick={() => change(r.id, 'pause')}
                        >
                          Pause
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={changeStatus.isPending}
                          onClick={() => change(r.id, 'resume')}
                        >
                          Resume
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={changeStatus.isPending}
                        onClick={() => change(r.id, 'end')}
                      >
                        End
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No recurring expenses"
              body="Add rent, salaries, or school fees so they show up for confirmation each month."
            />
          )
        ) : (
          <p className="text-sm text-muted-foreground">Loading rules…</p>
        )}
        {error ? <p className="text-sm text-danger">{error}</p> : null}
      </section>

      {canManage ? (
        <section className="space-y-4 border-t border-border pt-8">
          <h2 className="font-display text-xl">Add a monthly expense</h2>
          <CreateRuleForm householdId={householdId} today={today} />
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">Only admins can add or change rules.</p>
      )}
    </div>
  );
}
