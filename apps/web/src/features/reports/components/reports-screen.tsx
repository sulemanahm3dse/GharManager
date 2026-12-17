'use client';

import { useState } from 'react';
import {
  MAX_FORECAST_MONTHS_AHEAD,
  type YearMonth,
  addMonths,
  compareMoney,
  endOfMonth,
  isYearMonth,
  startOfMonth,
  todayInTimezone,
  yearMonthOf,
} from '@gharmanager/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MonthPicker } from '@/components/forms/month-picker';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/layout/page-header';
import { ErrorState } from '@/components/feedback/error-state';
import { downloadFile } from '@/lib/api/download';
import { errorText } from '@/lib/api/errors';
import { formatMoneyDisplay } from '@/lib/format/money';
import { formatMonthDisplay } from '@/lib/format/date';
import { useHousehold } from '@/features/households/api/households';
import {
  useBudgetPerformanceReport,
  useForecastReport,
  useMonthlyReport,
  useRecurringSummaryReport,
  useTrendsReport,
  useUtilitiesReport,
  useYearlyReport,
} from '../api/reports';

type Props = { householdId: string; initialMonth?: string };

export function ReportsScreen({ householdId, initialMonth }: Props) {
  const { data: hh } = useHousehold(householdId);
  const currentMonth = yearMonthOf(todayInTimezone(new Date(), hh?.timezone));
  const currentYear = Number(currentMonth.slice(0, 4));
  const [month, setMonth] = useState<YearMonth>(
    initialMonth && isYearMonth(initialMonth) ? initialMonth : currentMonth,
  );
  const [forecastMonth, setForecastMonth] = useState<YearMonth>(addMonths(currentMonth, 1));
  const [year, setYear] = useState(currentYear);
  const [pdfBusy, setPdfBusy] = useState<'monthly' | 'yearly' | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  async function downloadMonthlyPdf() {
    setPdfError(null);
    setPdfBusy('monthly');
    try {
      await downloadFile(
        `/households/${householdId}/reports/monthly.pdf?month=${encodeURIComponent(month)}`,
        `gharmanager-monthly-${month}.pdf`,
      );
    } catch (err) {
      setPdfError(errorText(err, 'Could not download the monthly PDF.'));
    } finally {
      setPdfBusy(null);
    }
  }

  async function downloadYearlyPdf() {
    setPdfError(null);
    setPdfBusy('yearly');
    try {
      await downloadFile(
        `/households/${householdId}/reports/yearly.pdf?year=${year}`,
        `gharmanager-yearly-${year}.pdf`,
      );
    } catch (err) {
      setPdfError(errorText(err, 'Could not download the yearly PDF.'));
    } finally {
      setPdfBusy(null);
    }
  }

  const from = startOfMonth(month);
  const to = endOfMonth(month);
  const monthly = useMonthlyReport(householdId, month);
  const utilities = useUtilitiesReport(householdId, from, to);
  const budgetPerf = useBudgetPerformanceReport(householdId, month);
  const forecast = useForecastReport(householdId, forecastMonth);
  const yearly = useYearlyReport(householdId, year);
  const trends = useTrendsReport(householdId, 12, 'category');
  const recurringSummary = useRecurringSummaryReport(householdId);

  function changeMonth(next: string) {
    if (!isYearMonth(next)) return;
    setMonth(next);
  }

  function changeForecastMonth(next: string) {
    if (!isYearMonth(next)) return;
    const max = addMonths(currentMonth, MAX_FORECAST_MONTHS_AHEAD);
    if (next < currentMonth || next > max) return;
    setForecastMonth(next);
  }

  const loading = monthly.isLoading || utilities.isLoading || budgetPerf.isLoading;
  const failed = monthly.isError || utilities.isError || budgetPerf.isError;

  return (
    <div className="space-y-10">
      <PageHeader
        title="Reports"
        description="Monthly and yearly spent, trends, forecast, and recurring commitments."
      />

      <Tabs defaultValue="monthly" className="space-y-6">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="monthly">Monthly</TabsTrigger>
          <TabsTrigger value="forecast">Forecast</TabsTrigger>
          <TabsTrigger value="yearly">Yearly</TabsTrigger>
          <TabsTrigger value="trends">Trends</TabsTrigger>
          <TabsTrigger value="recurring">Recurring</TabsTrigger>
        </TabsList>
        <TabsContent value="monthly" className="space-y-8">

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="ghost" onClick={() => changeMonth(addMonths(month, -1))}>
          ←
        </Button>
        <MonthPicker
          aria-label="Month"
          className="w-44"
          value={month}
          onChange={changeMonth}
        />
        <Button
          type="button"
          variant="ghost"
          disabled={month >= currentMonth}
          onClick={() => changeMonth(addMonths(month, 1))}
        >
          →
        </Button>
        <span className="text-sm text-muted-foreground">{formatMonthDisplay(month)}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pdfBusy !== null}
          onClick={() => void downloadMonthlyPdf()}
        >
          {pdfBusy === 'monthly' ? 'Preparing PDF…' : 'Download monthly PDF'}
        </Button>
      </div>
      {pdfError ? <p className="text-sm text-danger">{pdfError}</p> : null}

      {failed ? (
        <ErrorState body="Could not load the report for this month. Try again." />
      ) : loading ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="font-display text-xl">Summary (Spent)</h2>
            {monthly.data ? (
              <div className="space-y-1">
                <p className="font-display text-3xl">
                  {formatMoneyDisplay(monthly.data.summary.spentTotal)}
                </p>
                <p className="text-sm text-muted-foreground">
                  {monthly.data.summary.expenseCount} expenses · metric:{' '}
                  {monthly.data.summary.metric}
                </p>
                {monthly.data.budget ? (
                  <p className="text-sm text-muted-foreground">
                    Budget {formatMoneyDisplay(monthly.data.budget.spentTotal)} of{' '}
                    {formatMoneyDisplay(monthly.data.budget.totalAmount)} (
                    {monthly.data.budget.status}
                    {monthly.data.budget.utilizationPct !== null
                      ? ` · ${monthly.data.budget.utilizationPct}%`
                      : ''}
                    )
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">No budget set for this month.</p>
                )}
              </div>
            ) : null}
          </section>

          <section className="space-y-3 border-t border-border pt-8">
            <h2 className="font-display text-xl">By category (Spent)</h2>
            {monthly.data?.byCategory.length ? (
              <ul className="divide-y divide-border">
                {monthly.data.byCategory.map((c) => (
                  <li key={c.categoryId ?? c.name} className="flex justify-between gap-2 py-2 text-sm">
                    <span>
                      {c.name} · {c.percentage}%
                    </span>
                    <span>{formatMoneyDisplay(c.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No spending recorded for this month.</p>
            )}
          </section>

          <section className="space-y-3 border-t border-border pt-8">
            <h2 className="font-display text-xl">By payer (Spent)</h2>
            {monthly.data?.byPayer.length ? (
              <ul className="divide-y divide-border">
                {monthly.data.byPayer.map((p, i) => (
                  <li key={p.memberId ?? i} className="flex justify-between gap-2 py-2 text-sm">
                    <span>{p.memberId ? `Member ${p.memberId.slice(0, 8)}` : 'Unassigned'}</span>
                    <span>
                      {formatMoneyDisplay(p.amount)} · {p.count}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No payer breakdown.</p>
            )}
          </section>

          <section className="space-y-3 border-t border-border pt-8">
            <h2 className="font-display text-xl">Budget performance</h2>
            {budgetPerf.data?.exists ? (
              <div className="space-y-2 text-sm">
                <p>
                  Spent {formatMoneyDisplay(budgetPerf.data.spentTotal ?? '0')} of{' '}
                  {formatMoneyDisplay(budgetPerf.data.totalAmount ?? '0')} ·{' '}
                  {budgetPerf.data.status}
                </p>
                <p className="text-muted-foreground">
                  Committed bills (Outstanding):{' '}
                  {budgetPerf.data.committedBills
                    ? formatMoneyDisplay(budgetPerf.data.committedBills)
                    : '—'}
                </p>
                <p className="text-muted-foreground">
                  Planned recurring:{' '}
                  {budgetPerf.data.plannedRecurring
                    ? formatMoneyDisplay(budgetPerf.data.plannedRecurring)
                    : '—'}
                </p>
                <p className="text-muted-foreground">
                  Projected month-end:{' '}
                  {budgetPerf.data.projectedMonthEnd
                    ? formatMoneyDisplay(budgetPerf.data.projectedMonthEnd)
                    : 'n/a for past months'}
                </p>
                <p className="text-muted-foreground">
                  Projected vs budget:{' '}
                  {budgetPerf.data.projectedVsBudget
                    ? formatMoneyDisplay(budgetPerf.data.projectedVsBudget)
                    : '—'}
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No budget for this month.</p>
            )}
          </section>

          <section className="space-y-3 border-t border-border pt-8">
            <h2 className="font-display text-xl">Utilities (Billed / Paid / Outstanding)</h2>
            {utilities.data ? (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Totals — Billed {formatMoneyDisplay(utilities.data.totals.billed)} · Paid{' '}
                  {formatMoneyDisplay(utilities.data.totals.paid)} · Outstanding{' '}
                  {formatMoneyDisplay(utilities.data.totals.outstanding)}
                </p>
                {utilities.data.accounts.length ? (
                  <ul className="divide-y divide-border">
                    {utilities.data.accounts.map((a) => (
                      <li key={a.accountId} className="space-y-1 py-3 text-sm">
                        <p className="font-medium">
                          {a.nickname} · {a.utilityType}
                        </p>
                        <p className="text-muted-foreground">
                          Billed {formatMoneyDisplay(a.billed)} · Paid{' '}
                          {formatMoneyDisplay(a.paid)} · Outstanding{' '}
                          {formatMoneyDisplay(a.outstanding)} · {a.billCount} bills
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No utility bills in this month.</p>
                )}
              </div>
            ) : null}
          </section>
        </>
      )}
        </TabsContent>

        <TabsContent value="forecast">
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl">Forecast (Projected)</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={forecastMonth <= currentMonth}
              onClick={() => changeForecastMonth(addMonths(forecastMonth, -1))}
            >
              ←
            </Button>
            <MonthPicker
              aria-label="Forecast month"
              className="w-44"
              value={forecastMonth}
              onChange={changeForecastMonth}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={forecastMonth >= addMonths(currentMonth, MAX_FORECAST_MONTHS_AHEAD)}
              onClick={() => changeForecastMonth(addMonths(forecastMonth, 1))}
            >
              →
            </Button>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          How much to reserve for {formatMonthDisplay(forecastMonth)}. Known bills and recurring
          are separate from the variable average.
        </p>
        {forecast.isError ? (
          <ErrorState body="Could not load the forecast. Try another month." />
        ) : forecast.isLoading || !forecast.data ? (
          <p className="text-sm text-muted-foreground">Loading forecast…</p>
        ) : (
          <div className="space-y-3 text-sm">
            <p className="font-display text-3xl">{formatMoneyDisplay(forecast.data.estimate)}</p>
            <p className="text-muted-foreground">
              Band {formatMoneyDisplay(forecast.data.low)} – {formatMoneyDisplay(forecast.data.high)}{' '}
              · metric: {forecast.data.metric}
            </p>
            {forecast.data.notice ? (
              <p className="text-warning">{forecast.data.notice}</p>
            ) : null}
            <ul className="divide-y divide-border">
              <li className="flex justify-between gap-2 py-2">
                <span>Carried-over bills</span>
                <span>{formatMoneyDisplay(forecast.data.components.carriedOver)}</span>
              </li>
              <li className="flex justify-between gap-2 py-2">
                <span>Known bills due this month</span>
                <span>{formatMoneyDisplay(forecast.data.components.knownBills)}</span>
              </li>
              <li className="flex justify-between gap-2 py-2">
                <span>Planned recurring</span>
                <span>{formatMoneyDisplay(forecast.data.components.plannedRecurring)}</span>
              </li>
              <li className="flex justify-between gap-2 py-2">
                <span>Expected bills (not yet received)</span>
                <span>{formatMoneyDisplay(forecast.data.components.expectedBills)}</span>
              </li>
            </ul>
            {forecast.data.components.variable.length ? (
              <div className="space-y-2">
                <h3 className="font-medium">Variable (trailing average)</h3>
                <ul className="divide-y divide-border">
                  {forecast.data.components.variable.map((v) => (
                    <li key={v.categoryId} className="flex justify-between gap-2 py-2">
                      <span>{v.name}</span>
                      <span>{formatMoneyDisplay(v.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {forecast.data.unknown.length ? (
              <p className="text-muted-foreground">
                {forecast.data.unknown.length} utility account
                {forecast.data.unknown.length === 1 ? '' : 's'} need more bill history before an
                estimate.
              </p>
            ) : null}
            {forecast.data.budget ? (
              <p className="text-muted-foreground">
                Budget {formatMoneyDisplay(forecast.data.budget.total)} · difference{' '}
                {compareMoney(forecast.data.budget.difference, '0') >= 0
                  ? `${formatMoneyDisplay(forecast.data.budget.difference)} under`
                  : `${formatMoneyDisplay(forecast.data.budget.difference.replace(/^-/, ''))} over`}
              </p>
            ) : (
              <p className="text-muted-foreground">No budget set for the forecast month.</p>
            )}
          </div>
        )}
      </section>
        </TabsContent>

        <TabsContent value="yearly">
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl">Yearly (Spent)</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={year <= 2000}
              onClick={() => setYear((y) => y - 1)}
            >
              ←
            </Button>
            <Input
              type="number"
              aria-label="Year"
              className="w-28"
              min={2000}
              max={currentYear}
              value={year}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n) && n >= 2000 && n <= currentYear) setYear(n);
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={year >= currentYear}
              onClick={() => setYear((y) => Math.min(currentYear, y + 1))}
            >
              →
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pdfBusy !== null}
              onClick={() => void downloadYearlyPdf()}
            >
              {pdfBusy === 'yearly' ? 'Preparing PDF…' : 'Download yearly PDF'}
            </Button>
          </div>
        </div>
        {yearly.isError ? (
          <ErrorState body="Could not load the yearly report." />
        ) : yearly.isLoading || !yearly.data ? (
          <p className="text-sm text-muted-foreground">Loading yearly…</p>
        ) : (
          <div className="space-y-4 text-sm">
            <p className="font-display text-3xl">
              {formatMoneyDisplay(yearly.data.summary.yearTotal)}
            </p>
            <p className="text-muted-foreground">
              Avg {formatMoneyDisplay(yearly.data.summary.averagePerMonth)} over{' '}
              {yearly.data.summary.averageMonthCount} months
              {yearly.data.isPartialYear ? ' (partial year)' : ''}
              {yearly.data.summary.changeVsPreviousYear
                ? ` · vs prior year ${formatMoneyDisplay(yearly.data.summary.changeVsPreviousYear.change)}`
                : ''}
            </p>
            <ul className="divide-y divide-border">
              {yearly.data.monthlySeries.map((m) => (
                <li key={m.month} className="flex justify-between gap-2 py-2">
                  <span>
                    {formatMonthDisplay(m.month as YearMonth)}
                    {m.overBudget ? (
                      <span className="ml-2 text-danger">Over budget</span>
                    ) : null}
                  </span>
                  <span>{formatMoneyDisplay(m.spent)}</span>
                </li>
              ))}
            </ul>
            {yearly.data.categoryByMonth.length ? (
              <div className="space-y-2">
                <h3 className="font-medium">Categories</h3>
                <ul className="divide-y divide-border">
                  {yearly.data.categoryByMonth.slice(0, 12).map((c) => (
                    <li key={c.categoryId} className="flex justify-between gap-2 py-2">
                      <span>
                        {c.name} · {c.percentage}%
                      </span>
                      <span>{formatMoneyDisplay(c.yearTotal)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {yearly.data.topExpenses.length ? (
              <div className="space-y-2">
                <h3 className="font-medium">Top expenses</h3>
                <ul className="divide-y divide-border">
                  {yearly.data.topExpenses.map((e) => (
                    <li key={e.id} className="flex justify-between gap-2 py-2">
                      <span>
                        {e.description || e.categoryName || 'Expense'} · {e.expenseDate}
                      </span>
                      <span>{formatMoneyDisplay(e.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </section>
        </TabsContent>

        <TabsContent value="trends">
      <section className="space-y-4">
        <h2 className="font-display text-xl">Trends (Spent)</h2>
        <p className="text-sm text-muted-foreground">
          Last 12 complete months, with rising categories (≥10% for three months in a row, ≥ Rs
          1,000).
        </p>
        {trends.isError ? (
          <ErrorState body="Could not load trends." />
        ) : trends.isLoading || !trends.data ? (
          <p className="text-sm text-muted-foreground">Loading trends…</p>
        ) : (
          <div className="space-y-3 text-sm">
            <ul className="divide-y divide-border">
              {trends.data.series.months.map((m, i) => (
                <li key={m} className="flex justify-between gap-2 py-2">
                  <span>
                    {formatMonthDisplay(m as YearMonth)}
                    {trends.data.series.monthOverMonthPct[i] != null
                      ? ` · ${trends.data.series.monthOverMonthPct[i]}% MoM`
                      : ''}
                  </span>
                  <span>{formatMoneyDisplay(trends.data.series.totals[i] ?? '0')}</span>
                </li>
              ))}
            </ul>
            {trends.data.risingCategories.length ? (
              <div className="space-y-2">
                <h3 className="font-medium">Rising categories</h3>
                <ul className="divide-y divide-border">
                  {trends.data.risingCategories.map((c) => (
                    <li key={c.categoryId} className="py-2">
                      <p className="font-medium">{c.name}</p>
                      <p className="text-muted-foreground">
                        {c.growthPct.map((g) => `${g}%`).join(' → ')} · latest{' '}
                        {formatMoneyDisplay(c.amounts[c.amounts.length - 1] ?? '0')}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-muted-foreground">No rising categories in this window.</p>
            )}
          </div>
        )}
      </section>
        </TabsContent>

        <TabsContent value="recurring">
      <section className="space-y-4">
        <h2 className="font-display text-xl">Recurring commitments</h2>
        {recurringSummary.isError ? (
          <ErrorState body="Could not load recurring summary." />
        ) : recurringSummary.isLoading || !recurringSummary.data ? (
          <p className="text-sm text-muted-foreground">Loading recurring…</p>
        ) : (
          <div className="space-y-3 text-sm">
            <p>
              Total monthly equivalent{' '}
              <span className="font-medium">
                {formatMoneyDisplay(recurringSummary.data.totalMonthlyCommitment)}
              </span>
            </p>
            {recurringSummary.data.data.length ? (
              <ul className="divide-y divide-border">
                {recurringSummary.data.data.map((r) => (
                  <li key={r.ruleId} className="space-y-1 py-3">
                    <p className="font-medium">{r.name}</p>
                    <p className="text-muted-foreground">
                      {formatMoneyDisplay(r.amount)} · every {r.intervalCount}{' '}
                      {r.frequency.toLowerCase()} · ≈ {formatMoneyDisplay(r.monthlyEquivalent)}
                      /mo
                    </p>
                    <p className="text-muted-foreground">
                      Confirmed this year: {formatMoneyDisplay(r.confirmedThisYear)} (
                      {r.confirmedCountThisYear})
                      {r.nextOccurrence
                        ? ` · next ${r.nextOccurrence.date}`
                        : ''}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">No active recurring rules.</p>
            )}
          </div>
        )}
      </section>
        </TabsContent>
      </Tabs>
    </div>
  );
}
