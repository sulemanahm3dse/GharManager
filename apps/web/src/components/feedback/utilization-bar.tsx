import { Progress } from '@/components/ui/progress';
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
    <Progress
      value={width}
      aria-label={label}
      indicatorClassName={cn(
        status === 'EXCEEDED' ? 'bg-danger' : status === 'WARNING' ? 'bg-warning' : 'bg-primary',
      )}
    />
  );
}

export function budgetStatusText(status: BudgetStatus): string {
  if (status === 'EXCEEDED') return 'Over budget';
  if (status === 'WARNING') return 'Close to limit';
  return 'On track';
}
