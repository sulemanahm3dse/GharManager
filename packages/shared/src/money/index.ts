/** Money as decimal strings — never use JS number for arithmetic. */

const MONEY_RE = /^-?\d+(\.\d{1,2})?$/;
const MAX_EXPENSE = '99999999.99';

export type MoneyString = string & { readonly __brand: 'MoneyString' };

export function isMoneyString(value: string): boolean {
  if (!MONEY_RE.test(value)) return false;
  // Normalize leading zeros check: allow "0", "0.50", "1500.00"
  return true;
}

export function parseMoney(value: string): MoneyString {
  const trimmed = value.trim();
  if (!isMoneyString(trimmed)) {
    throw new Error(`Invalid money value: ${value}`);
  }
  return normalizeMoney(trimmed) as MoneyString;
}

export function normalizeMoney(value: string): string {
  const negative = value.startsWith('-');
  const raw = negative ? value.slice(1) : value;
  const [intPart = '0', fracPart = ''] = raw.split('.');
  const normalizedInt = intPart.replace(/^0+(?=\d)/, '') || '0';
  const normalizedFrac = (fracPart + '00').slice(0, 2);
  return `${negative ? '-' : ''}${normalizedInt}.${normalizedFrac}`;
}

/** Compare two money strings. Returns -1, 0, or 1. */
export function compareMoney(a: string, b: string): -1 | 0 | 1 {
  const aa = toScaledInt(normalizeMoney(a));
  const bb = toScaledInt(normalizeMoney(b));
  if (aa < bb) return -1;
  if (aa > bb) return 1;
  return 0;
}

export function addMoney(a: string, b: string): MoneyString {
  const sum = toScaledInt(normalizeMoney(a)) + toScaledInt(normalizeMoney(b));
  return fromScaledInt(sum) as MoneyString;
}

export function subtractMoney(a: string, b: string): MoneyString {
  const diff = toScaledInt(normalizeMoney(a)) - toScaledInt(normalizeMoney(b));
  return fromScaledInt(diff) as MoneyString;
}

export function isPositiveMoney(value: string): boolean {
  return compareMoney(value, '0') > 0;
}

export function isNonNegativeMoney(value: string): boolean {
  return compareMoney(value, '0') >= 0;
}

export function assertExpenseAmount(value: string): MoneyString {
  const money = parseMoney(value);
  if (!isPositiveMoney(money)) {
    throw new Error('Expense amount must be positive');
  }
  if (compareMoney(money, MAX_EXPENSE) > 0) {
    throw new Error(`Expense amount exceeds maximum of ${MAX_EXPENSE}`);
  }
  return money;
}

function toScaledInt(value: string): bigint {
  const negative = value.startsWith('-');
  const raw = negative ? value.slice(1) : value;
  const [intPart = '0', fracPart = '00'] = raw.split('.');
  const scaled = BigInt(intPart) * 100n + BigInt(fracPart.padEnd(2, '0').slice(0, 2));
  return negative ? -scaled : scaled;
}

function fromScaledInt(scaled: bigint): string {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const intPart = abs / 100n;
  const fracPart = abs % 100n;
  return `${negative ? '-' : ''}${intPart}.${fracPart.toString().padStart(2, '0')}`;
}
