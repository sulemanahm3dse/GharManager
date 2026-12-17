'use client';

import * as React from 'react';
import { format, parse } from 'date-fns';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type Props = {
  value: string; // YYYY-MM
  onChange: (value: string) => void;
  className?: string;
  'aria-label'?: string;
};

export function MonthPicker({ value, onChange, className, 'aria-label': ariaLabel }: Props) {
  const [open, setOpen] = React.useState(false);
  const parsed = value ? parse(value, 'yyyy-MM', new Date()) : new Date();
  const initialYear = Number.isNaN(parsed.getTime()) ? new Date().getFullYear() : parsed.getFullYear();
  const [year, setYear] = React.useState(initialYear);

  React.useEffect(() => {
    if (value) {
      const y = Number(value.slice(0, 4));
      if (!Number.isNaN(y)) setYear(y);
    }
  }, [value]);

  const selectedYear = value ? Number(value.slice(0, 4)) : null;
  const selectedMonth = value ? Number(value.slice(5, 7)) - 1 : null;

  const displayLabel =
    value && !Number.isNaN(parsed.getTime()) ? format(parsed, 'MMMM yyyy') : 'Pick month';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={ariaLabel}
          className={cn(
            'h-10 justify-start gap-2 px-3 text-left font-normal',
            !value && 'text-muted-foreground',
            className,
          )}
        >
          <Icon icon="solar:calendar-linear" className="h-4 w-4 text-muted-foreground" />
          <span>{displayLabel}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3" align="start">
        <div className="mb-3 flex items-center justify-between">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-7 w-7"
            onClick={() => setYear((y) => y - 1)}
            aria-label="Previous year"
          >
            <Icon icon="solar:alt-arrow-left-linear" className="h-4 w-4" />
          </Button>
          <span className="text-sm font-medium">{year}</span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-7 w-7"
            onClick={() => setYear((y) => y + 1)}
            aria-label="Next year"
          >
            <Icon icon="solar:alt-arrow-right-linear" className="h-4 w-4" />
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {MONTHS.map((m, idx) => {
            const isSelected = selectedYear === year && selectedMonth === idx;
            return (
              <Button
                key={m}
                type="button"
                variant={isSelected ? 'default' : 'ghost'}
                size="sm"
                className="h-8 text-xs font-normal"
                onClick={() => {
                  const mm = String(idx + 1).padStart(2, '0');
                  onChange(`${year}-${mm}`);
                  setOpen(false);
                }}
              >
                {m}
              </Button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
