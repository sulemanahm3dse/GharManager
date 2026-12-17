import { duplicateWindow, shouldCheckDuplicates } from './duplicate-check';

describe('duplicate check (BR-EXP-8)', () => {
  it('spans two days either side', () => {
    expect(duplicateWindow('2027-03-01')).toEqual({ from: '2027-02-27', to: '2027-03-03' });
  });

  it('is skipped only when explicitly confirmed', () => {
    expect(shouldCheckDuplicates(undefined)).toBe(true);
    expect(shouldCheckDuplicates(false)).toBe(true);
    expect(shouldCheckDuplicates(true)).toBe(false);
  });
});
