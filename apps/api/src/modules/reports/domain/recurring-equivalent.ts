import { fromCents, toCents } from '../../expenses/domain/expense-amount';

type Frequency = 'WEEKLY' | 'MONTHLY' | 'YEARLY';

/**
 * Monthly commitment equivalent (doc 11):
 * - MONTHLY: amount / interval
 * - WEEKLY: amount * 52 / 12 / interval
 * - YEARLY: amount / 12 / interval
 */
export function monthlyEquivalentCents(
  amount: string,
  frequency: Frequency,
  intervalCount: number,
): bigint {
  const interval = BigInt(Math.max(1, intervalCount));
  const amountCents = toCents(amount);
  switch (frequency) {
    case 'WEEKLY':
      return (amountCents * 52n) / (12n * interval);
    case 'MONTHLY':
      return amountCents / interval;
    case 'YEARLY':
      return amountCents / (12n * interval);
  }
}

export function monthlyEquivalent(
  amount: string,
  frequency: Frequency,
  intervalCount: number,
): string {
  return fromCents(monthlyEquivalentCents(amount, frequency, intervalCount));
}
