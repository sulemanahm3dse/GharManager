import { type DateOnly } from '@gharmanager/shared';
import {
  MAX_CUSTOM_CATEGORIES,
  canCreateCustomCategory,
  firstBlockingBudgetMonth,
} from './catalog-policy';

describe('catalog policy', () => {
  it('caps custom categories', () => {
    expect(canCreateCustomCategory(0)).toBe(true);
    expect(canCreateCustomCategory(MAX_CUSTOM_CATEGORIES - 1)).toBe(true);
    expect(canCreateCustomCategory(MAX_CUSTOM_CATEGORIES)).toBe(false);
  });

  it('uses the first day of the current month for budget blocking', () => {
    expect(firstBlockingBudgetMonth('2027-03-17' as DateOnly).toISOString()).toBe(
      '2027-03-01T00:00:00.000Z',
    );
  });
});
