import en from './messages/en.json';

type Messages = typeof en;
type MessageKey = keyof Messages;

const catalog: Messages = en;

export function t(key: MessageKey | string, fallback?: string): string {
  if (key in catalog) {
    return catalog[key as MessageKey];
  }
  return fallback ?? key;
}
