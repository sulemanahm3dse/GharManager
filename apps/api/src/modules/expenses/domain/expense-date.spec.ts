import {
  addDays,
  expenseDateIssue,
  fromDbDate,
  isRangeWithinYears,
  oldestAllowedExpenseDate,
  shiftMonths,
  toDbDate,
} from './expense-date';

describe('expense dates', () => {
  it('adds days across month and year boundaries', () => {
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
    expect(addDays('2027-01-01', -2)).toBe('2026-12-30');
  });

  it('shifts months with month-end clamping', () => {
    expect(shiftMonths('2027-03-31', -1)).toBe('2027-02-28');
    expect(shiftMonths('2028-02-29', -12)).toBe('2027-02-28');
    expect(shiftMonths('2027-01-15', 60)).toBe('2032-01-15');
  });

  it('allows today back to 12 months ago (BR-DT-4)', () => {
    const today = '2027-06-15';
    expect(oldestAllowedExpenseDate(today)).toBe('2026-06-15');
    expect(expenseDateIssue('2027-06-15', today)).toBeNull();
    expect(expenseDateIssue('2026-06-15', today)).toBeNull();
  });

  it('rejects future and too-old dates', () => {
    const today = '2027-06-15';
    expect(expenseDateIssue('2027-06-16', today)).toBe('DATE_IN_FUTURE');
    expect(expenseDateIssue('2026-06-14', today)).toBe('DATE_TOO_OLD');
  });

  it('bounds report ranges', () => {
    expect(isRangeWithinYears('2022-01-01', '2027-01-01', 5)).toBe(true);
    expect(isRangeWithinYears('2022-01-01', '2027-01-02', 5)).toBe(false);
    expect(isRangeWithinYears('2027-01-02', '2027-01-01', 5)).toBe(false);
  });

  it('round-trips date-only values through Date', () => {
    expect(fromDbDate(toDbDate('2027-02-08'))).toBe('2027-02-08');
  });
});
