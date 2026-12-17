'use client';

import Link from 'next/link';
import { useState } from 'react';
import { todayInTimezone } from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { StatusBadge } from '@/components/feedback/status-badge';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { DateField } from '@/components/forms/date-field';
import { routes } from '@/config/routes';
import { errorText } from '@/lib/api/errors';
import { formatDateDisplay } from '@/lib/format/date';
import { formatMoneyDisplay } from '@/lib/format/money';
import { useHousehold } from '@/features/households/api/households';
import {
  useAccountAnalysis,
  useArchiveUtilityAccount,
  useCreateMeterReading,
  useMeterReadings,
  useUtilityAccount,
  useUtilityBills,
} from '../api/utilities';

type Props = { householdId: string; accountId: string };

export function AccountDetailScreen({ householdId, accountId }: Props) {
  const { data: hh } = useHousehold(householdId);
  const account = useUtilityAccount(householdId, accountId);
  const analysis = useAccountAnalysis(householdId, accountId);
  const bills = useUtilityBills(householdId, { accountId });
  const readings = useMeterReadings(householdId, accountId);
  const createReading = useCreateMeterReading(householdId);
  const archive = useArchiveUtilityAccount(householdId, accountId);

  const today = todayInTimezone(new Date(), hh?.timezone);
  const [readingDate, setReadingDate] = useState<string>(today);
  const [readingValue, setReadingValue] = useState('');
  const [isReset, setIsReset] = useState(false);
  const [readingError, setReadingError] = useState<string | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);

  if (account.isError) {
    return <ErrorState title="Account not found" body="It may have been removed or you lack access." />;
  }
  if (!account.data) {
    return <p className="text-sm text-muted-foreground">Loading account…</p>;
  }

  const a = account.data;
  const billRows = bills.data?.pages.flatMap((p) => p.data) ?? [];
  const canManage = hh?.role === 'OWNER' || hh?.role === 'ADMIN';

  async function onAddReading(e: React.FormEvent) {
    e.preventDefault();
    setReadingError(null);
    if (!readingValue.trim()) {
      setReadingError('Enter a reading value.');
      return;
    }
    try {
      await createReading.mutateAsync({
        utilityAccountId: accountId,
        readingDate: readingDate as Parameters<typeof createReading.mutateAsync>[0]['readingDate'],
        readingValue: readingValue.trim(),
        isReset,
      });
      setReadingValue('');
      setIsReset(false);
    } catch (err) {
      setReadingError(errorText(err, 'Could not save reading.'));
    }
  }

  return (
    <div className="space-y-10">
      <Link
        href={routes.utilities(householdId)}
        className="min-h-11 inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
      >
        ← Utilities
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title={a.nickname}
          description={`${a.providerName}${a.accountNumber ? ` · ${a.accountNumber}` : ''}`}
        />
        <Button asChild>
          <Link href={routes.newUtilityBill(householdId, a.id)}>Add bill</Link>
        </Button>
      </div>

      {!a.isActive ? (
        <p role="status" className="rounded-md border border-border bg-muted/40 p-3 text-sm">
          This account is archived.
        </p>
      ) : null}

      <section className="space-y-3">
        <Card>
          <CardHeader>
            <CardTitle>Analysis (Billed)</CardTitle>
            <CardDescription>
              Seasonal and cost-per-unit trends from bills and readings. Billed amounts are not spending.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
        {analysis.isError ? (
          <p className="text-sm text-muted-foreground">Could not load analysis.</p>
        ) : !analysis.data ? (
          <p className="text-sm text-muted-foreground">Loading analysis…</p>
        ) : analysis.data.series.length === 0 ? (
          <p className="text-sm text-muted-foreground">No billed history yet.</p>
        ) : (
          <div className="space-y-4">
            {analysis.data.average.billed ? (
              <p className="text-sm text-muted-foreground">
                Average billed {formatMoneyDisplay(analysis.data.average.billed)}
                {analysis.data.average.units
                  ? ` · avg units ${analysis.data.average.units}${a.unit ? ` ${a.unit}` : ''}`
                  : ''}
                {analysis.data.average.costPerUnit
                  ? ` · avg cost/unit ${formatMoneyDisplay(analysis.data.average.costPerUnit)}`
                  : ''}
              </p>
            ) : null}
            {analysis.data.insights?.seasonal.note ? (
              <p className="text-sm">
                <span className="font-medium">Seasonal: </span>
                {analysis.data.insights.seasonal.note}
                {analysis.data.insights.seasonal.vsLastYearAmount
                  ? ` (${formatMoneyDisplay(analysis.data.insights.seasonal.vsLastYearAmount)} vs last year)`
                  : ''}
              </p>
            ) : null}
            {analysis.data.insights?.costPerUnitTrend.latest ? (
              <p className="text-sm">
                <span className="font-medium">Cost per unit: </span>
                {formatMoneyDisplay(analysis.data.insights.costPerUnitTrend.latest)}
                {analysis.data.insights.costPerUnitTrend.direction === 'UP'
                  ? ' · rising'
                  : analysis.data.insights.costPerUnitTrend.direction === 'DOWN'
                    ? ' · falling'
                    : analysis.data.insights.costPerUnitTrend.direction === 'FLAT'
                      ? ' · steady'
                      : ''}
                {analysis.data.insights.costPerUnitTrend.changePct != null
                  ? ` (${analysis.data.insights.costPerUnitTrend.changePct}% vs prior bill)`
                  : ''}
                {analysis.data.insights.costPerUnitTrend.direction === 'UP' &&
                analysis.data.series[analysis.data.series.length - 1]?.vsPrevious?.pct != null &&
                Math.abs(
                  analysis.data.series[analysis.data.series.length - 1]!.vsPrevious!.pct!,
                ) < 2
                  ? ' — tariff or tax may have changed while usage stayed flat.'
                  : ''}
              </p>
            ) : null}
            <ul className="divide-y divide-border">
              {[...analysis.data.series].reverse().slice(0, 12).map((p) => (
                <li key={p.billId} className="space-y-1 py-3 text-sm">
                  <div className="flex flex-wrap justify-between gap-2">
                    <Link
                      href={routes.utilityBill(householdId, p.billId)}
                      className="font-medium hover:underline"
                    >
                      {formatDateDisplay(p.periodStart)}–{formatDateDisplay(p.periodEnd)}
                      {p.isUnusuallyHigh ? <StatusBadge status="HIGH" className="ms-2" /> : null}
                      {p.gapBefore ? (
                        <span className="ml-2 text-muted-foreground">Gap</span>
                      ) : null}
                    </Link>
                    <span>{formatMoneyDisplay(p.billed)}</span>
                  </div>
                  <p className="text-muted-foreground">
                    {p.units
                      ? `${p.units}${a.unit ? ` ${a.unit}` : ''}${
                          p.unitsSource === 'READINGS' ? ' (from readings)' : ''
                        }`
                      : 'Units unknown'}
                    {p.costPerUnit ? ` · ${formatMoneyDisplay(p.costPerUnit)}/unit` : ''}
                  </p>
                  <p className="text-muted-foreground">
                    {p.vsPrevious?.pct != null
                      ? `vs prev ${p.vsPrevious.pct}%`
                      : 'vs prev —'}
                    {p.vsLastYear?.pct != null
                      ? ` · vs last year ${p.vsLastYear.pct}%`
                      : ' · vs last year —'}
                    {p.vsAvg3?.pct != null ? ` · vs 3-bill avg ${p.vsAvg3.pct}%` : ''}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
          </CardContent>
        </Card>
      </section>

      <section className="space-y-3 border-t border-border pt-8">
        <h2 className="font-display text-xl">Recent bills</h2>
        {bills.isError ? (
          <p className="text-sm text-muted-foreground">Could not load bills.</p>
        ) : billRows.length === 0 ? (
          <EmptyState title="No bills yet" body="Record the first bill for this account." />
        ) : (
          <ul className="divide-y divide-border">
            {billRows.slice(0, 10).map((b) => (
              <li key={b.id}>
                <Link
                  href={routes.utilityBill(householdId, b.id)}
                  className="flex flex-wrap justify-between gap-2 py-3 text-sm hover:bg-muted/40"
                >
                  <span>
                    Due {formatDateDisplay(b.dueDate)} · {b.status}
                  </span>
                  <span>{formatMoneyDisplay(b.amountDue)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4 border-t border-border pt-8">
        <h2 className="font-display text-xl">Meter readings</h2>
        {readings.isError ? (
          <p className="text-sm text-muted-foreground">Could not load readings.</p>
        ) : !readings.data ? (
          <p className="text-sm text-muted-foreground">Loading readings…</p>
        ) : readings.data.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No readings recorded yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {readings.data.data.map((r) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span>{formatDateDisplay(r.readingDate)}</span>
                <span>
                  {r.readingValue}
                  {r.unit ? ` ${r.unit}` : ''}
                  {r.isReset ? ' (reset)' : ''}
                  {r.consumptionSincePrevious
                    ? ` · +${r.consumptionSincePrevious}`
                    : ''}
                </span>
              </li>
            ))}
          </ul>
        )}

        {a.isActive ? (
          <form className="max-w-md space-y-3" onSubmit={onAddReading}>
            <h3 className="text-sm font-medium">Add reading</h3>
            <label className="block space-y-2 text-sm">
              <span>Date</span>
              <DateField value={readingDate} onChange={setReadingDate} />
            </label>
            <label className="block space-y-2 text-sm">
              <span>Value</span>
              <Input
                value={readingValue}
                inputMode="decimal"
                placeholder="0.000"
                onChange={(e) => setReadingValue(e.target.value)}
              />
            </label>
            <div className="flex items-center gap-2 text-sm">
              <Checkbox
                id="meter-reset"
                checked={isReset}
                onCheckedChange={(v) => setIsReset(v === true)}
              />
              <Label htmlFor="meter-reset" className="font-normal">
                Meter was reset
              </Label>
            </div>
            {readingError ? <p className="text-sm text-danger">{readingError}</p> : null}
            <Button type="submit" disabled={createReading.isPending}>
              Save reading
            </Button>
          </form>
        ) : null}
      </section>

      {canManage && a.isActive ? (
        <section className="max-w-md space-y-3 border-t border-border pt-8">
          <h2 className="font-display text-xl text-danger">Archive account</h2>
          <p className="text-sm text-muted-foreground">
            Archived accounts stop appearing in the default list. Existing bills stay available.
          </p>
          {archiveError ? <p className="text-sm text-danger">{archiveError}</p> : null}
          <Button
            type="button"
            variant="destructive"
            disabled={archive.isPending}
            onClick={() => setArchiveOpen(true)}
          >
            Archive account
          </Button>
          <ConfirmDialog
            open={archiveOpen}
            onOpenChange={setArchiveOpen}
            title="Archive this account?"
            description="Archived accounts leave the default list. Existing bills stay available."
            confirmLabel="Archive"
            destructive
            onConfirm={() => {
              setArchiveError(null);
              archive
                .mutateAsync()
                .then(() => setArchiveOpen(false))
                .catch((err: unknown) => setArchiveError(errorText(err, 'Could not archive.')));
            }}
          />
        </section>
      ) : null}
    </div>
  );
}
