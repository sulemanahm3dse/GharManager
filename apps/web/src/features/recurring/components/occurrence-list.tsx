'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { errorText } from '@/lib/api/errors';
import { formatDateDisplay } from '@/lib/format/date';
import { formatMoneyDisplay } from '@/lib/format/money';
import { type OccurrenceDto, useConfirmOccurrence, useSkipOccurrence } from '../api/recurring';

type Props = {
  householdId: string;
  occurrences: Pick<OccurrenceDto, 'id' | 'ruleName' | 'scheduledDate' | 'plannedAmount' | 'category'>[];
  today: string;
};

/** Planned recurring expenses with Confirm (records the expense) and Skip actions. */
export function OccurrenceList({ householdId, occurrences, today }: Props) {
  const confirm = useConfirmOccurrence(householdId);
  const skip = useSkipOccurrence(householdId);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  // One key per occurrence so a retried confirm after a dropped response is not recorded twice.
  const confirmKeys = useRef(new Map<string, string>());

  async function run(id: string, work: () => Promise<unknown>) {
    setBusyId(id);
    setErrors(({ [id]: _removed, ...rest }) => rest);
    try {
      await work();
    } catch (err) {
      setErrors((prev) => ({ ...prev, [id]: errorText(err) }));
    } finally {
      setBusyId(null);
    }
  }

  function confirmKey(id: string) {
    let key = confirmKeys.current.get(id);
    if (!key) {
      key = crypto.randomUUID();
      confirmKeys.current.set(id, key);
    }
    return key;
  }

  return (
    <div>
      {occurrences.map((o) => (
        <div key={o.id} className="border-b border-border py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium">
                {o.ruleName} · {formatMoneyDisplay(o.plannedAmount)}
              </p>
              <p className="text-sm text-muted-foreground">
                {o.category.name} ·{' '}
                {o.scheduledDate < today ? (
                  <span className="text-warning">Due {formatDateDisplay(o.scheduledDate)}</span>
                ) : o.scheduledDate === today ? (
                  'Due today'
                ) : (
                  `Due ${formatDateDisplay(o.scheduledDate)}`
                )}
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                disabled={busyId === o.id}
                onClick={() =>
                  void run(o.id, () =>
                    confirm.mutateAsync({ occurrenceId: o.id, idempotencyKey: confirmKey(o.id) }),
                  )
                }
              >
                Confirm
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busyId === o.id}
                onClick={() => void run(o.id, () => skip.mutateAsync(o.id))}
              >
                Skip
              </Button>
            </div>
          </div>
          {errors[o.id] ? <p className="mt-2 text-sm text-danger">{errors[o.id]}</p> : null}
        </div>
      ))}
    </div>
  );
}
