import { type YearMonth } from '@gharmanager/shared';
import {
  RECURRING_HORIZON_DAYS,
  type RecurrenceSchedule,
  canCreateActiveRule,
  clampedDay,
  lifecycleTarget,
  mergeSchedule,
  occurrenceDates,
  plannedDatesFrom,
  recurrenceIssue,
  resolveSchedule,
  weekdayOf,
} from './recurrence';
import { diffRule } from './rule-changes';

function monthly(startDate: string, dayOfMonth: number, extra: Partial<RecurrenceSchedule> = {}) {
  return resolveSchedule({ frequency: 'MONTHLY', startDate, dayOfMonth, ...extra });
}

describe('BR-REC-3 month-end clamping', () => {
  it('clamps day 31 to the last day of shorter months', () => {
    expect(occurrenceDates(monthly('2027-01-31', 31), '2027-01-01', '2027-06-30')).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
      '2027-05-31',
      '2027-06-30',
    ]);
  });

  it('uses 29 February in a leap year', () => {
    expect(occurrenceDates(monthly('2028-01-30', 30), '2028-02-01', '2028-03-31')).toEqual([
      '2028-02-29',
      '2028-03-30',
    ]);
  });

  it('does not drift after a clamped month', () => {
    expect(occurrenceDates(monthly('2027-02-28', 31), '2027-02-01', '2027-04-30')).toEqual([
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });

  it('clamps helper only when the day exceeds the month', () => {
    expect(clampedDay('2027-02' as YearMonth, 30)).toBe('2027-02-28');
    expect(clampedDay('2027-02' as YearMonth, 5)).toBe('2027-02-05');
  });
});

describe('monthly schedules', () => {
  it('defaults dayOfMonth to the start date day', () => {
    const s = resolveSchedule({ frequency: 'MONTHLY', startDate: '2027-01-17' });
    expect(s.dayOfMonth).toBe(17);
    expect(s.weekday).toBeNull();
  });

  it('skips a first-month date that falls before the start date', () => {
    expect(occurrenceDates(monthly('2027-01-15', 10), '2027-01-01', '2027-03-31')).toEqual([
      '2027-02-10',
      '2027-03-10',
    ]);
  });

  it('honours intervalCount', () => {
    expect(
      occurrenceDates(monthly('2027-01-05', 5, { intervalCount: 3 }), '2027-01-01', '2027-12-31'),
    ).toEqual(['2027-01-05', '2027-04-05', '2027-07-05', '2027-10-05']);
  });

  it('jumps ahead for long-running rules and keeps the interval phase', () => {
    const s = monthly('2020-01-31', 31, { intervalCount: 2 });
    expect(occurrenceDates(s, '2027-02-01', '2027-06-30')).toEqual(['2027-03-31', '2027-05-31']);
  });

  it('stops at endDate', () => {
    const s = monthly('2027-01-01', 1, { endDate: '2027-03-01' });
    expect(occurrenceDates(s, '2027-01-01', '2027-12-31')).toEqual([
      '2027-01-01',
      '2027-02-01',
      '2027-03-01',
    ]);
  });
});

describe('weekly schedules', () => {
  it('uses weekday 0-6 with 0 as Sunday', () => {
    expect(weekdayOf('2027-01-03')).toBe(0);
    expect(weekdayOf('2027-01-04')).toBe(1);
  });

  it('starts on the first matching weekday on or after the start date', () => {
    const s = resolveSchedule({ frequency: 'WEEKLY', startDate: '2027-01-01', weekday: 1 });
    expect(occurrenceDates(s, '2027-01-01', '2027-01-31')).toEqual([
      '2027-01-04',
      '2027-01-11',
      '2027-01-18',
      '2027-01-25',
    ]);
  });

  it('defaults weekday to the start date and honours intervalCount', () => {
    const s = resolveSchedule({ frequency: 'WEEKLY', startDate: '2027-01-04', intervalCount: 2 });
    expect(s.weekday).toBe(1);
    expect(occurrenceDates(s, '2027-01-01', '2027-02-28')).toEqual([
      '2027-01-04',
      '2027-01-18',
      '2027-02-01',
      '2027-02-15',
    ]);
  });

  it('keeps the interval phase when the window starts later', () => {
    const s = resolveSchedule({ frequency: 'WEEKLY', startDate: '2027-01-04', intervalCount: 2 });
    expect(occurrenceDates(s, '2027-01-05', '2027-01-31')).toEqual(['2027-01-18']);
  });
});

describe('yearly schedules', () => {
  it('uses month and day of the start date and clamps 29 February', () => {
    const s = resolveSchedule({ frequency: 'YEARLY', startDate: '2028-02-29' });
    expect(s.dayOfMonth).toBeNull();
    expect(occurrenceDates(s, '2028-01-01', '2032-12-31')).toEqual([
      '2028-02-29',
      '2029-02-28',
      '2030-02-28',
      '2031-02-28',
      '2032-02-29',
    ]);
  });
});

describe('BR-REC-2 generation window', () => {
  it('never backfills dates before today and stops at the 35-day horizon', () => {
    const s = monthly('2026-11-01', 1);
    expect(RECURRING_HORIZON_DAYS).toBe(35);
    expect(plannedDatesFrom(s, '2027-01-10', '2027-01-10')).toEqual(['2027-02-01']);
  });

  it('includes today and the horizon day itself', () => {
    const s = resolveSchedule({ frequency: 'WEEKLY', startDate: '2027-01-04' });
    expect(plannedDatesFrom(s, '2027-01-04', '2027-01-04')).toEqual([
      '2027-01-04',
      '2027-01-11',
      '2027-01-18',
      '2027-01-25',
      '2027-02-01',
      '2027-02-08',
    ]);
  });

  it('starts at a future start date', () => {
    expect(plannedDatesFrom(monthly('2027-03-15', 15), '2027-03-01', '2027-03-01')).toEqual([
      '2027-03-15',
    ]);
  });
});

describe('recurrence validation', () => {
  it('rejects day fields that do not belong to the frequency', () => {
    expect(recurrenceIssue({ frequency: 'WEEKLY', startDate: '2027-01-01', dayOfMonth: 5 })).toBe(
      'dayOfMonth',
    );
    expect(recurrenceIssue({ frequency: 'YEARLY', startDate: '2027-01-01', dayOfMonth: 5 })).toBe(
      'dayOfMonth',
    );
    expect(recurrenceIssue({ frequency: 'MONTHLY', startDate: '2027-01-01', weekday: 2 })).toBe(
      'weekday',
    );
  });

  it('rejects an end before the start and out-of-range values', () => {
    expect(
      recurrenceIssue({ frequency: 'MONTHLY', startDate: '2027-02-01', endDate: '2027-01-31' }),
    ).toBe('endDate');
    expect(recurrenceIssue({ frequency: 'MONTHLY', startDate: '2027-01-01', intervalCount: 13 })).toBe(
      'intervalCount',
    );
    expect(recurrenceIssue({ frequency: 'WEEKLY', startDate: '2027-01-01', weekday: 7 })).toBe(
      'weekday',
    );
  });

  it('accepts a valid rule', () => {
    expect(
      recurrenceIssue({ frequency: 'MONTHLY', startDate: '2027-01-01', dayOfMonth: 31, endDate: '2027-01-01' }),
    ).toBeNull();
  });
});

describe('REC-03 schedule merge', () => {
  const current = monthly('2027-01-15', 15);

  it('drops inherited day fields when the frequency changes', () => {
    const merged = mergeSchedule(current, { frequency: 'WEEKLY' });
    expect(recurrenceIssue(merged)).toBeNull();
    expect(resolveSchedule(merged)).toMatchObject({ dayOfMonth: null, weekday: weekdayOf('2027-01-15') });
  });

  it('still rejects an explicitly incompatible field', () => {
    expect(recurrenceIssue(mergeSchedule(current, { frequency: 'WEEKLY', dayOfMonth: 3 }))).toBe(
      'dayOfMonth',
    );
  });

  it('clears endDate with null and keeps it when omitted', () => {
    const ended = { ...current, endDate: '2027-06-30' };
    expect(mergeSchedule(ended, {}).endDate).toBe('2027-06-30');
    expect(mergeSchedule(ended, { endDate: null }).endDate).toBeNull();
  });
});

describe('rule diff', () => {
  const base = {
    name: 'Rent',
    categoryId: 'c1',
    paymentMethodId: 'p1',
    paidByMemberId: null,
    amount: '50000.00',
    autoConfirm: false,
    ...monthly('2027-01-01', 1),
  };

  it('treats undefined as not sent and null as a value', () => {
    expect(diffRule(base, { name: undefined, paymentMethodId: null })).toEqual({
      paymentMethodId: null,
    });
  });

  it('ignores unchanged values', () => {
    expect(diffRule(base, { amount: '50000.00', dayOfMonth: 1 })).toEqual({});
  });
});

describe('REC-04 lifecycle and limit', () => {
  it('allows only valid transitions', () => {
    expect(lifecycleTarget('ACTIVE', 'pause')).toBe('PAUSED');
    expect(lifecycleTarget('PAUSED', 'pause')).toBeNull();
    expect(lifecycleTarget('PAUSED', 'resume')).toBe('ACTIVE');
    expect(lifecycleTarget('ACTIVE', 'resume')).toBeNull();
    expect(lifecycleTarget('ACTIVE', 'end')).toBe('ENDED');
    expect(lifecycleTarget('PAUSED', 'end')).toBe('ENDED');
    expect(lifecycleTarget('ENDED', 'end')).toBeNull();
    expect(lifecycleTarget('ENDED', 'resume')).toBeNull();
  });

  it('caps active rules at 50', () => {
    expect(canCreateActiveRule(49)).toBe(true);
    expect(canCreateActiveRule(50)).toBe(false);
  });
});
