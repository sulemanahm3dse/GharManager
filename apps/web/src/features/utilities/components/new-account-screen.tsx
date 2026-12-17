'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { UTILITY_TYPES, type UtilityType } from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/layout/page-header';
import { routes } from '@/config/routes';
import { errorText } from '@/lib/api/errors';
import { useCreateUtilityAccount, useUtilityProviders } from '../api/utilities';

const TYPE_LABEL: Record<UtilityType, string> = {
  ELECTRICITY: 'Electricity',
  GAS: 'Gas',
  WATER: 'Water',
  INTERNET: 'Internet',
  MOBILE: 'Mobile',
  OTHER: 'Other',
};

export function NewAccountScreen({ householdId }: { householdId: string }) {
  const router = useRouter();
  const create = useCreateUtilityAccount(householdId);
  const [utilityType, setUtilityType] = useState<UtilityType>('ELECTRICITY');
  const providers = useUtilityProviders(householdId, utilityType);
  const [providerId, setProviderId] = useState('');
  const [customProviderName, setCustomProviderName] = useState('');
  const [useCustom, setUseCustom] = useState(false);
  const [nickname, setNickname] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [meterNumber, setMeterNumber] = useState('');
  const [unit, setUnit] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const providerOptions = useMemo(
    () => providers.data?.data.filter((p) => p.utilityType === utilityType) ?? [],
    [providers.data, utilityType],
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!nickname.trim()) {
      setError('Enter a nickname for this account.');
      return;
    }
    if (!useCustom && !providerId) {
      setError('Choose a provider, or enter a custom provider name.');
      return;
    }
    if (useCustom && !customProviderName.trim()) {
      setError('Enter a custom provider name.');
      return;
    }
    try {
      const created = await create.mutateAsync({
        utilityType,
        nickname: nickname.trim(),
        ...(useCustom
          ? { customProviderName: customProviderName.trim() }
          : { providerId }),
        ...(accountNumber.trim() ? { accountNumber: accountNumber.trim() } : {}),
        ...(meterNumber.trim() ? { meterNumber: meterNumber.trim() } : {}),
        ...(unit.trim() ? { unit: unit.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      router.push(routes.utilityAccount(householdId, created.id));
    } catch (err) {
      setError(errorText(err, 'Could not create account.'));
    }
  }

  return (
    <div className="space-y-8">
      <Link
        href={routes.utilities(householdId)}
        className="min-h-11 inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
      >
        ← Utilities
      </Link>
      <PageHeader title="Add utility account" description="Electricity, gas, water, internet, or mobile." />

      <form className="max-w-xl space-y-4" onSubmit={onSubmit}>
        <label className="block space-y-2 text-sm">
          <span>Type</span>
          <select
            className="h-11 w-full rounded-md border border-border bg-background px-2"
            value={utilityType}
            onChange={(e) => {
              setUtilityType(e.target.value as UtilityType);
              setProviderId('');
            }}
          >
            {UTILITY_TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={useCustom}
            onChange={(e) => setUseCustom(e.target.checked)}
          />
          Use a custom provider name
        </label>

        {useCustom ? (
          <label className="block space-y-2 text-sm">
            <span>Provider name</span>
            <Input
              value={customProviderName}
              maxLength={60}
              onChange={(e) => setCustomProviderName(e.target.value)}
            />
          </label>
        ) : (
          <label className="block space-y-2 text-sm">
            <span>Provider</span>
            <select
              className="h-11 w-full rounded-md border border-border bg-background px-2"
              value={providerId}
              onChange={(e) => setProviderId(e.target.value)}
            >
              <option value="">Select provider</option>
              {providerOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="block space-y-2 text-sm">
          <span>Nickname</span>
          <Input
            value={nickname}
            maxLength={60}
            placeholder="e.g. Home electricity"
            onChange={(e) => setNickname(e.target.value)}
          />
        </label>

        <label className="block space-y-2 text-sm">
          <span>Account number (optional)</span>
          <Input
            value={accountNumber}
            maxLength={40}
            onChange={(e) => setAccountNumber(e.target.value)}
          />
        </label>

        <label className="block space-y-2 text-sm">
          <span>Meter number (optional)</span>
          <Input value={meterNumber} maxLength={40} onChange={(e) => setMeterNumber(e.target.value)} />
        </label>

        <label className="block space-y-2 text-sm">
          <span>Unit (optional)</span>
          <Input
            value={unit}
            maxLength={20}
            placeholder="e.g. kWh"
            onChange={(e) => setUnit(e.target.value)}
          />
        </label>

        <label className="block space-y-2 text-sm">
          <span>Notes (optional)</span>
          <Input value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
        </label>

        {error ? <p className="text-sm text-danger">{error}</p> : null}

        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? 'Saving…' : 'Save account'}
        </Button>
      </form>
    </div>
  );
}
