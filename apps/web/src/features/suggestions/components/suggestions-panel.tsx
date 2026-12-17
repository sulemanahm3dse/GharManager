'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { routes } from '@/config/routes';
import {
  dismissSuggestionKey,
  isSuggestionsEnabled,
  readDismissedKeys,
  setSuggestionsEnabled,
  useSuggestions,
} from '../api/suggestions';

type Props = { householdId: string };

export function SuggestionsPanel({ householdId }: Props) {
  const [enabled, setEnabled] = useState(false);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setEnabled(isSuggestionsEnabled(householdId));
    setDismissed(readDismissedKeys(householdId));
    setHydrated(true);
  }, [householdId]);

  const query = useSuggestions(householdId, enabled && hydrated);

  const visible = useMemo(() => {
    const rows = query.data?.data ?? [];
    return rows.filter((s) => !dismissed.has(s.key));
  }, [query.data?.data, dismissed]);

  if (!hydrated) return <Skeleton className="h-28 w-full" />;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div className="space-y-1">
          <CardTitle>Suggestions</CardTitle>
          <CardDescription>
            Optional tips for budget pacing and possible recurring expenses.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="suggestions-toggle" className="text-sm font-normal text-muted-foreground">
            {enabled ? 'On' : 'Off'}
          </Label>
          <Switch
            id="suggestions-toggle"
            checked={enabled}
            onCheckedChange={(on) => {
              setSuggestionsEnabled(householdId, on);
              setEnabled(on);
            }}
          />
        </div>
      </CardHeader>
      <CardContent>
        {!enabled ? (
          <p className="text-sm text-muted-foreground">Turn on to see nudges for this household.</p>
        ) : query.isError ? (
          <p className="text-sm text-muted-foreground">Could not load suggestions right now.</p>
        ) : query.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : visible.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing to suggest right now.</p>
        ) : (
          <ul className="space-y-4">
            {visible.map((s) => {
              const href =
                s.hrefHint === 'budget'
                  ? routes.budget(householdId)
                  : s.hrefHint === 'recurring'
                    ? routes.recurring(householdId)
                    : null;
              return (
                <li key={s.key} className="rounded-md border border-border p-3">
                  <p className="font-medium">{s.title}</p>
                  <p className="text-sm text-muted-foreground">{s.body}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {href ? (
                      <Button asChild size="sm" variant="outline">
                        <Link href={href}>Open</Link>
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        dismissSuggestionKey(householdId, s.key);
                        setDismissed(readDismissedKeys(householdId));
                      }}
                    >
                      Dismiss
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
