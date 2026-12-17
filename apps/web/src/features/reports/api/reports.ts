import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';

export type MonthlyReport = {
  month: string;
  generatedAt: string;
  currency: string;
  summary: { spentTotal: string; expenseCount: number; metric: string };
  budget: {
    totalAmount: string;
    spentTotal: string;
    remaining: string;
    utilizationPct: number | null;
    status: string;
    metric: string;
  } | null;
  byCategory: Array<{
    categoryId: string | null;
    name: string;
    amount: string;
    count: number;
    percentage: number;
    metric: string;
  }>;
  byPayer: Array<{
    memberId: string | null;
    amount: string;
    count: number;
    metric: string;
  }>;
};

export type UtilitiesReport = {
  from: string;
  to: string;
  generatedAt: string;
  totals: {
    billed: string;
    paid: string;
    outstanding: string;
    metrics: Record<string, string>;
  };
  accounts: Array<{
    accountId: string;
    nickname: string;
    utilityType: string;
    billed: string;
    paid: string;
    outstanding: string;
    billCount: number;
  }>;
};

export type BudgetPerformanceReport = {
  month: string;
  exists: boolean;
  totalAmount?: string;
  spentTotal?: string;
  remaining?: string;
  utilizationPct: number | null;
  status: string | null;
  elapsedFraction?: number | null;
  committedBills: string | null;
  plannedRecurring: string | null;
  projectedMonthEnd: string | null;
  projectedVsBudget: string | null;
  metrics?: Record<string, string>;
  categories: Array<{
    categoryId: string;
    name: string;
    limit: string;
    spent: string;
    utilizationPct: number | null;
    status: string;
  }>;
};

export function useMonthlyReport(householdId: string, month: string) {
  return useQuery({
    queryKey: queryKeys.monthlyReport(householdId, month),
    queryFn: () =>
      apiClient<MonthlyReport>(
        `/households/${householdId}/reports/monthly?month=${encodeURIComponent(month)}`,
      ),
    enabled: Boolean(householdId && month),
  });
}

export function useUtilitiesReport(householdId: string, from: string, to: string) {
  return useQuery({
    queryKey: queryKeys.utilitiesReport(householdId, from, to),
    queryFn: () =>
      apiClient<UtilitiesReport>(
        `/households/${householdId}/reports/utilities?from=${from}&to=${to}`,
      ),
    enabled: Boolean(householdId && from && to),
  });
}

export function useBudgetPerformanceReport(householdId: string, month: string) {
  return useQuery({
    queryKey: queryKeys.budgetPerformanceReport(householdId, month),
    queryFn: () =>
      apiClient<BudgetPerformanceReport>(
        `/households/${householdId}/reports/budget-performance?month=${encodeURIComponent(month)}`,
      ),
    enabled: Boolean(householdId && month),
  });
}

export type ForecastReport = {
  month: string;
  generatedAt: string;
  metric: string;
  estimate: string;
  low: string;
  high: string;
  components: {
    carriedOver: string;
    knownBills: string;
    plannedRecurring: string;
    expectedBills: string;
    variable: Array<{ categoryId: string; name: string; amount: string }>;
  };
  unknown: string[];
  notice: string | null;
  budget: { total: string; difference: string } | null;
  metrics: Record<string, string>;
};

export function useForecastReport(householdId: string, month: string) {
  return useQuery({
    queryKey: queryKeys.forecastReport(householdId, month),
    queryFn: () =>
      apiClient<ForecastReport>(
        `/households/${householdId}/reports/forecast?month=${encodeURIComponent(month)}`,
      ),
    enabled: Boolean(householdId && month),
  });
}

export type YearlyReport = {
  year: number;
  generatedAt: string;
  isPartialYear: boolean;
  summary: {
    yearTotal: string;
    averagePerMonth: string;
    averageMonthCount: number;
    highestMonth: { month: string; amount: string } | null;
    lowestMonth: { month: string; amount: string } | null;
    changeVsPreviousYear: {
      previousYearTotal: string;
      change: string;
      changePct: number | null;
    } | null;
    metric: string;
  };
  monthlySeries: Array<{
    month: string;
    spent: string;
    budgetTotal: string | null;
    overBudget: boolean;
  }>;
  categoryByMonth: Array<{
    categoryId: string;
    name: string;
    yearTotal: string;
    percentage: number;
  }>;
  budgetDiscipline: {
    monthsOverBudget: string[];
    categoriesOftenOver: Array<{ categoryId: string; name: string; monthsOver: number }>;
  };
  utilities: Array<{
    accountId: string;
    nickname: string;
    utilityType: string;
    yearTotal: string;
    averageBill: string;
    highestBill: string;
    changeVsPreviousYear: string;
  }>;
  recurring: {
    totalMonthlyCommitment: string;
    confirmedThisYearTotal: string;
    rules: Array<{
      ruleId: string;
      name: string;
      monthlyEquivalent: string;
      confirmedThisYear: string;
    }>;
  };
  topExpenses: Array<{
    id: string;
    expenseDate: string;
    amount: string;
    description: string | null;
    categoryName: string | null;
  }>;
};

export function useYearlyReport(householdId: string, year: number) {
  return useQuery({
    queryKey: queryKeys.yearlyReport(householdId, year),
    queryFn: () =>
      apiClient<YearlyReport>(`/households/${householdId}/reports/yearly?year=${year}`),
    enabled: Boolean(householdId && year >= 2000),
  });
}

export type TrendsReport = {
  from: string;
  to: string;
  groupBy: string;
  series: {
    months: string[];
    totals: string[];
    movingAverage3: Array<string | null>;
    monthOverMonthPct: Array<number | null>;
  };
  risingCategories: Array<{
    categoryId: string;
    name: string;
    months: string[];
    amounts: string[];
    growthPct: number[];
  }>;
};

export function useTrendsReport(
  householdId: string,
  months = 12,
  groupBy: 'category' | 'total' = 'category',
) {
  return useQuery({
    queryKey: queryKeys.trendsReport(householdId, months, groupBy),
    queryFn: () =>
      apiClient<TrendsReport>(
        `/households/${householdId}/reports/trends?months=${months}&groupBy=${groupBy}`,
      ),
    enabled: Boolean(householdId),
  });
}

export type RecurringSummaryReport = {
  year: number;
  totalMonthlyCommitment: string;
  data: Array<{
    ruleId: string;
    name: string;
    amount: string;
    frequency: string;
    intervalCount: number;
    monthlyEquivalent: string;
    nextOccurrence: { date: string; amount: string } | null;
    confirmedThisYear: string;
    confirmedCountThisYear: number;
  }>;
};

export function useRecurringSummaryReport(householdId: string) {
  return useQuery({
    queryKey: queryKeys.recurringSummaryReport(householdId),
    queryFn: () =>
      apiClient<RecurringSummaryReport>(
        `/households/${householdId}/reports/recurring-summary`,
      ),
    enabled: Boolean(householdId),
  });
}
