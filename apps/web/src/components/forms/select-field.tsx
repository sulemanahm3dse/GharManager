'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

const EMPTY = '__empty__';

type Item = { value: string; label: string };

type Props = {
  value: string;
  onValueChange: (value: string) => void;
  items: Item[];
  placeholder?: string;
  emptyLabel?: string;
  'aria-label'?: string;
  className?: string;
  disabled?: boolean;
};

export function SelectField({
  value,
  onValueChange,
  items,
  placeholder,
  emptyLabel,
  className,
  disabled,
  'aria-label': ariaLabel,
}: Props) {
  const resolved = value === '' && emptyLabel ? EMPTY : value;
  return (
    <Select
      value={resolved || undefined}
      onValueChange={(next) => onValueChange(next === EMPTY ? '' : next)}
      disabled={disabled}
    >
      <SelectTrigger className={cn('w-auto min-w-40', className)} aria-label={ariaLabel}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {emptyLabel ? <SelectItem value={EMPTY}>{emptyLabel}</SelectItem> : null}
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
