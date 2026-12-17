import { Icon } from '@iconify/react';
import { Badge, type BadgeProps } from '@/components/ui/badge';

const MAP: Record<
  string,
  { variant: NonNullable<BadgeProps['variant']>; icon: string; label: string }
> = {
  OK: { variant: 'success', icon: 'solar:check-circle-linear', label: 'On track' },
  WARNING: { variant: 'warning', icon: 'solar:danger-triangle-linear', label: 'Close to limit' },
  EXCEEDED: { variant: 'danger', icon: 'solar:danger-circle-linear', label: 'Over budget' },
  OPEN: { variant: 'secondary', icon: 'solar:clock-circle-linear', label: 'Open' },
  PARTIALLY_PAID: {
    variant: 'warning',
    icon: 'solar:danger-triangle-linear',
    label: 'Partially paid',
  },
  PAID: { variant: 'success', icon: 'solar:check-circle-linear', label: 'Paid' },
  VOID: { variant: 'outline', icon: 'solar:danger-circle-linear', label: 'Void' },
  OVERDUE: { variant: 'danger', icon: 'solar:danger-circle-linear', label: 'Overdue' },
  HIGH: { variant: 'warning', icon: 'solar:danger-triangle-linear', label: 'High' },
  PLANNED: { variant: 'secondary', icon: 'solar:clock-circle-linear', label: 'Planned' },
  CONFIRMED: { variant: 'success', icon: 'solar:check-circle-linear', label: 'Confirmed' },
  SKIPPED: { variant: 'outline', icon: 'solar:danger-circle-linear', label: 'Skipped' },
  PENDING: { variant: 'secondary', icon: 'solar:clock-circle-linear', label: 'Pending' },
};

type Props = {
  status: string;
  label?: string;
  className?: string;
};

export function StatusBadge({ status, label, className }: Props) {
  const mapped = MAP[status] ?? {
    variant: 'outline' as const,
    icon: 'solar:clock-circle-linear',
    label: status,
  };
  return (
    <Badge variant={mapped.variant} className={className}>
      <Icon icon={mapped.icon} className="h-3 w-3" aria-hidden />
      {label ?? mapped.label}
    </Badge>
  );
}
