'use client';

import * as React from 'react';
import { isMoneyString } from '@gharmanager/shared';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

type Props = {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  name?: string;
  disabled?: boolean;
  className?: string;
  autoFocus?: boolean;
  placeholder?: string;
  'aria-invalid'?: boolean;
};

export function MoneyInput({ value, onChange, className, ...props }: Props) {
  const [touched, setTouched] = React.useState(false);
  const valid = value === '' || isMoneyString(value);

  return (
    <Input
      inputMode="decimal"
      autoComplete="off"
      value={value}
      aria-invalid={touched && !valid ? true : props['aria-invalid']}
      className={cn(!valid && touched && 'border-danger', className)}
      onBlur={() => setTouched(true)}
      onChange={(e) => {
        const next = e.target.value.replace(/[^\d.]/g, '');
        const parts = next.split('.');
        const sanitized =
          parts.length > 2
            ? `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}`
            : parts[1] !== undefined
              ? `${parts[0]}.${parts[1].slice(0, 2)}`
              : next;
        onChange(sanitized);
      }}
      {...props}
    />
  );
}
