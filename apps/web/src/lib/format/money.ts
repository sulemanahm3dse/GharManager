/** Display-only formatting. Arithmetic lives in @gharmanager/shared/money. */

export function formatMoneyDisplay(value: string, currency = 'PKR'): string {
  const [intPart = '0', fracPart = '00'] = value.replace(/^-/, '').split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sign = value.startsWith('-') ? '-' : '';
  return `${sign}${currency} ${grouped}.${(fracPart + '00').slice(0, 2)}`;
}
