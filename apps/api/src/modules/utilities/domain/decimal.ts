/** Exact fixed-scale arithmetic for money (scale 2) and units or readings (scale 3). */

export function toScaled(value: string, scale: number): bigint {
  const negative = value.startsWith('-');
  const raw = negative ? value.slice(1) : value;
  const [intPart = '0', fracPart = ''] = raw.split('.');
  const scaled =
    BigInt(intPart || '0') * 10n ** BigInt(scale) +
    BigInt((fracPart + '0'.repeat(scale)).slice(0, scale) || '0');
  return negative ? -scaled : scaled;
}

export function fromScaled(n: bigint, scale: number): string {
  const negative = n < 0n;
  const abs = negative ? -n : n;
  const base = 10n ** BigInt(scale);
  const frac = scale > 0 ? `.${(abs % base).toString().padStart(scale, '0')}` : '';
  return `${negative ? '-' : ''}${abs / base}${frac}`;
}

/** Half-up division for non-negative operands. */
export function divRound(n: bigint, d: bigint): bigint {
  return (n * 2n + d) / (2n * d);
}

export function compareScaled(a: string, b: string, scale: number): -1 | 0 | 1 {
  const x = toScaled(a, scale);
  const y = toScaled(b, scale);
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Display-only ratio rounded to 2 decimals; null when the base is zero. */
export function ratio(value: bigint, base: bigint): number | null {
  if (base === 0n) return null;
  return Number(divRound(value * 100n, base)) / 100;
}
