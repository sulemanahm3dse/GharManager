'use client';

import * as React from 'react';
import { format, parse } from 'date-fns';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

type Props = {
  value: string; // YYYY-MM-DDTHH:mm
  onChange: (value: string) => void;
  id?: string;
  disabled?: boolean;
  className?: string;
};

export function DateTimeField({ value, onChange, id, disabled, className }: Props) {
  const [open, setOpen] = React.useState(false);

  const [datePart, timePart] = value ? value.split('T') : ['', '09:00'];
  const selected = React.useMemo(() => {
    if (!datePart) return undefined;
    const parsed = parse(datePart, 'yyyy-MM-dd', new Date());
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }, [datePart]);

  const time = timePart || '09:00';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          className={cn(
            'h-10 w-full justify-start gap-2 px-3 text-left font-normal',
            !selected && 'text-muted-foreground',
            className,
          )}
        >
          <Icon icon="solar:calendar-linear" className="h-4 w-4 text-muted-foreground" />
          <span>{selected ? `${format(selected, 'PPP')} at ${time}` : 'Pick date & time'}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected}
          onSelect={(date) => {
            if (date) {
              onChange(`${format(date, 'yyyy-MM-dd')}T${time}`);
            }
          }}
        />
        <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2">
          <span className="text-xs text-muted-foreground">Time</span>
          <Input
            type="time"
            value={time}
            onChange={(e) => {
              const d = datePart || format(new Date(), 'yyyy-MM-dd');
              onChange(`${d}T${e.target.value || '09:00'}`);
            }}
            className="h-8 w-32"
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
