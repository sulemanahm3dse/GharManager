import { cn } from '@/lib/utils';

export type BudgetStatus = 'OK' | 'WARNING' | 'EXCEEDED';

type Props = {
  pct: number | null;
  status: BudgetStatus;
  label: string;
};

export function UtilizationBar({ pct, status, label }: Props) {
  const width = Math.max(0, Math.min(pct ?? 0, 100));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(width)}
      className="h-2 w-full overflow-hidden rounded-full bg-muted"
    >
      <div
        className={cn(
          'h-full rounded-full',
          status === 'EXCEEDED' ? 'bg-danger' : status === 'WARNING' ? 'bg-warning' : 'bg-primary',
        )}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

export function budgetStatusText(status: BudgetStatus): string {
  if (status === 'EXCEEDED') return 'Over budget';
  if (status === 'WARNING') return 'Close to limit';
  return 'On track';
}
