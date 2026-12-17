import { MAX_EXPENSE_AMOUNT, compareMoney, isMoneyString } from '@gharmanager/shared';

export type ExpenseAmountIssue = 'AMOUNT_INVALID' | 'AMOUNT_PRECISION' | 'AMOUNT_TOO_LARGE';

/** BR-MNY: positive, at most 2 decimals, within the single-expense maximum. */
export function expenseAmountIssue(value: string): ExpenseAmountIssue | null {
  if (!/^\d+(\.\d+)?$/.test(value)) return 'AMOUNT_INVALID';
  if (!isMoneyString(value)) return 'AMOUNT_PRECISION';
  if (compareMoney(value, '0') <= 0) return 'AMOUNT_INVALID';
  if (compareMoney(value, MAX_EXPENSE_AMOUNT) > 0) return 'AMOUNT_TOO_LARGE';
  return null;
}

export function toCents(value: string): bigint {
  const negative = value.startsWith('-');
  const raw = negative ? value.slice(1) : value;
  const [intPart = '0', fracPart = ''] = raw.split('.');
  const cents = BigInt(intPart) * 100n + BigInt((fracPart + '00').slice(0, 2));
  return negative ? -cents : cents;
}

export function fromCents(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  return `${negative ? '-' : ''}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`;
}
