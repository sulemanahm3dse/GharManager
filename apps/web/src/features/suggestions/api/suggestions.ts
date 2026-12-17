import { useQuery } from '@tanstack/react-query';
import { type SuggestionType } from '@gharmanager/shared';
import { apiClient } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';

export type SuggestionDto = {
  key: string;
  type: SuggestionType;
  title: string;
  body: string;
  hrefHint: 'budget' | 'recurring' | null;
  meta: Record<string, string | number | null>;
};

const ENABLED_KEY = (householdId: string) => `gm:suggestions:enabled:${householdId}`;
const DISMISSED_KEY = (householdId: string) => `gm:suggestions:dismissed:${householdId}`;

export function isSuggestionsEnabled(householdId: string): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(ENABLED_KEY(householdId)) === '1';
}

export function setSuggestionsEnabled(householdId: string, enabled: boolean) {
  window.localStorage.setItem(ENABLED_KEY(householdId), enabled ? '1' : '0');
}

export function readDismissedKeys(householdId: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(DISMISSED_KEY(householdId));
    const arr = raw ? (JSON.parse(raw) as string[]) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

export function dismissSuggestionKey(householdId: string, key: string) {
  const set = readDismissedKeys(householdId);
  set.add(key);
  window.localStorage.setItem(DISMISSED_KEY(householdId), JSON.stringify([...set]));
}

export function useSuggestions(householdId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.suggestions(householdId),
    queryFn: () =>
      apiClient<{ generatedAt: string; data: SuggestionDto[] }>(
        `/households/${householdId}/suggestions`,
      ),
    enabled: Boolean(householdId) && enabled,
  });
}
