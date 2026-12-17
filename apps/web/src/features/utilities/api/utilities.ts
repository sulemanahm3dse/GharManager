import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type BillStatus,
  type CreateMeterReadingInput,
  type CreateUtilityAccountInput,
  type CreateUtilityBillInput,
  type CreateUtilityPaymentInput,
  type UpdateUtilityBillInput,
  type UtilityType,
} from '@gharmanager/shared';
import { apiClient } from '@/lib/api/client';
import { invalidateSpending, invalidateUtilities } from '@/lib/query/invalidation';
import { queryKeys } from '@/lib/query/keys';

export type UtilityProviderDto = {
  id: string;
  name: string;
  utilityType: UtilityType;
  scope: 'GLOBAL' | 'HOUSEHOLD';
};

export type UtilityAccountDto = {
  id: string;
  utilityType: UtilityType;
  providerId: string | null;
  customProviderName: string | null;
  providerName: string;
  nickname: string;
  accountNumber: string | null;
  meterNumber: string | null;
  unit: string | null;
  expenseCategoryId: string;
  category: { id: string; name: string; archived: boolean };
  notes: string | null;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type UtilityBillDto = {
  id: string;
  utilityAccountId: string;
  account: {
    id: string;
    nickname: string;
    utilityType: UtilityType;
    unit: string | null;
    providerName: string;
  };
  billingPeriodStart: string;
  billingPeriodEnd: string;
  issueDate: string | null;
  dueDate: string;
  amountDue: string;
  amountDueLate: string | null;
  unitsConsumed: string | null;
  billReference: string | null;
  lineItems: Array<{ label: string; amount: string }>;
  paidAmount: string;
  status: BillStatus;
  outstanding: string;
  payableToday: string;
  isOverdue: boolean;
  isUnusuallyHigh: boolean;
  enteredByMemberId: string;
  voidedAt: string | null;
  voidReason: string | null;
  createdAt: string;
  updatedAt: string;
};

export type UtilityPaymentDto = {
  id: string;
  billId: string;
  expenseId: string | null;
  amount: string;
  paymentDate: string;
  paymentMethodId: string | null;
  paymentMethod: { id: string; name: string; archived: boolean } | null;
  paidByMemberId: string | null;
  paidBy: { memberId: string; displayName: string } | null;
  reference: string | null;
  status: 'ACTIVE' | 'VOID';
  voidedAt: string | null;
  voidReason: string | null;
  createdAt: string;
};

export type UtilityBillDetailDto = UtilityBillDto & {
  payments: UtilityPaymentDto[];
  highBill: {
    basis: string;
    average: string;
    averageUnits: string | null;
    ratio: number;
  } | null;
};

export type MeterReadingDto = {
  id: string;
  utilityAccountId: string;
  utilityBillId: string | null;
  readingDate: string;
  readingValue: string;
  isReset: boolean;
  unit: string | null;
  consumptionSincePrevious: string | null;
  previousReadingDate: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AnalysisChange = { amount: string; pct: number | null };

export type AccountAnalysisDto = {
  accountId: string;
  unit: string | null;
  months: number;
  from: string;
  to: string;
  series: Array<{
    billId: string;
    periodStart: string;
    periodEnd: string;
    billed: string;
    units: string | null;
    unitsSource: 'BILL' | 'READINGS' | null;
    costPerUnit: string | null;
    vsPrevious: AnalysisChange | null;
    vsLastYear: AnalysisChange | null;
    vsAvg3: AnalysisChange | null;
    gapBefore: boolean;
    isUnusuallyHigh: boolean;
  }>;
  average: { billed: string | null; units: string | null; costPerUnit: string | null };
  insights?: {
    costPerUnitTrend: {
      direction: 'UP' | 'DOWN' | 'FLAT' | 'UNKNOWN';
      latest: string | null;
      previous: string | null;
      changePct: number | null;
    };
    seasonal: {
      latestPeriodEnd: string | null;
      vsLastYearPct: number | null;
      vsLastYearAmount: string | null;
      note: string | null;
    };
    metrics: Record<string, string>;
  };
};

export type BillListFilters = {
  accountId?: string;
  status?: BillStatus;
  overdue?: boolean;
  unusuallyHigh?: boolean;
};

const PAGE_SIZE = 20;

export function useUtilityProviders(householdId: string, utilityType?: UtilityType) {
  const params = new URLSearchParams();
  if (utilityType) params.set('utilityType', utilityType);
  const qs = params.toString();
  return useQuery({
    queryKey: queryKeys.utilityProviders(householdId, utilityType),
    queryFn: () =>
      apiClient<{ data: UtilityProviderDto[] }>(
        `/households/${householdId}/utility-providers${qs ? `?${qs}` : ''}`,
      ),
  });
}

export function useUtilityAccounts(householdId: string, includeArchived = false) {
  return useQuery({
    queryKey: queryKeys.utilityAccounts(householdId, includeArchived),
    queryFn: () => {
      const params = new URLSearchParams();
      if (includeArchived) params.set('includeArchived', 'true');
      const qs = params.toString();
      return apiClient<{ data: UtilityAccountDto[] }>(
        `/households/${householdId}/utility-accounts${qs ? `?${qs}` : ''}`,
      );
    },
  });
}

export function useUtilityAccount(householdId: string, accountId: string) {
  return useQuery({
    queryKey: queryKeys.utilityAccount(householdId, accountId),
    queryFn: () =>
      apiClient<UtilityAccountDto>(`/households/${householdId}/utility-accounts/${accountId}`),
  });
}

export function useAccountAnalysis(householdId: string, accountId: string, months = 12) {
  return useQuery({
    queryKey: queryKeys.utilityAccountAnalysis(householdId, accountId, months),
    queryFn: () =>
      apiClient<AccountAnalysisDto>(
        `/households/${householdId}/utility-accounts/${accountId}/analysis?months=${months}`,
      ),
  });
}

export function useCreateUtilityAccount(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateUtilityAccountInput) =>
      apiClient<UtilityAccountDto>(`/households/${householdId}/utility-accounts`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => {
      void invalidateUtilities(qc, householdId);
    },
  });
}

export function useArchiveUtilityAccount(householdId: string, accountId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiClient<UtilityAccountDto>(
        `/households/${householdId}/utility-accounts/${accountId}/archive`,
        { method: 'POST' },
      ),
    onSuccess: () => {
      void invalidateUtilities(qc, householdId);
    },
  });
}

export function useUtilityBills(householdId: string, filters: BillListFilters) {
  return useInfiniteQuery({
    queryKey: queryKeys.utilityBillList(householdId, filters),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
      if (filters.accountId) params.set('accountId', filters.accountId);
      if (filters.status) params.set('status', filters.status);
      if (filters.overdue !== undefined) params.set('overdue', String(filters.overdue));
      if (filters.unusuallyHigh !== undefined) {
        params.set('unusuallyHigh', String(filters.unusuallyHigh));
      }
      if (pageParam) params.set('cursor', pageParam);
      return apiClient<{
        data: UtilityBillDto[];
        page: { nextCursor: string | null; hasMore: boolean };
      }>(`/households/${householdId}/utility-bills?${params}`);
    },
    getNextPageParam: (last) => (last.page.hasMore ? last.page.nextCursor : null),
  });
}

export function useUtilityBill(householdId: string, billId: string) {
  return useQuery({
    queryKey: queryKeys.utilityBill(householdId, billId),
    queryFn: () =>
      apiClient<UtilityBillDetailDto>(`/households/${householdId}/utility-bills/${billId}`),
  });
}

export function useCreateUtilityBill(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateUtilityBillInput) =>
      apiClient<UtilityBillDto>(`/households/${householdId}/utility-bills`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => {
      void invalidateUtilities(qc, householdId);
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard(householdId) });
    },
  });
}

export function useUpdateUtilityBill(householdId: string, billId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateUtilityBillInput) =>
      apiClient<UtilityBillDto>(`/households/${householdId}/utility-bills/${billId}`, {
        method: 'PATCH',
        body,
      }),
    onSuccess: () => {
      void invalidateUtilities(qc, householdId);
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard(householdId) });
    },
  });
}

export function useVoidUtilityBill(householdId: string, billId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reason: string) =>
      apiClient<UtilityBillDto>(`/households/${householdId}/utility-bills/${billId}/void`, {
        method: 'POST',
        body: { reason },
      }),
    onSuccess: () => {
      void invalidateUtilities(qc, householdId);
      void invalidateSpending(qc, householdId);
    },
  });
}

export function useRecordPayment(householdId: string, billId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      body,
      idempotencyKey,
    }: {
      body: CreateUtilityPaymentInput;
      idempotencyKey: string;
    }) =>
      apiClient<UtilityPaymentDto>(`/households/${householdId}/utility-bills/${billId}/payments`, {
        method: 'POST',
        body,
        idempotencyKey,
      }),
    onSuccess: () => {
      void invalidateUtilities(qc, householdId);
      void invalidateSpending(qc, householdId);
    },
  });
}

export function useVoidPayment(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: string; reason: string }) =>
      apiClient<UtilityPaymentDto>(
        `/households/${householdId}/utility-payments/${paymentId}/void`,
        { method: 'POST', body: { reason } },
      ),
    onSuccess: () => {
      void invalidateUtilities(qc, householdId);
      void invalidateSpending(qc, householdId);
    },
  });
}

export function useMeterReadings(householdId: string, accountId: string) {
  return useQuery({
    queryKey: queryKeys.meterReadings(householdId, accountId),
    queryFn: () =>
      apiClient<{ data: MeterReadingDto[] }>(
        `/households/${householdId}/meter-readings?accountId=${accountId}`,
      ),
    enabled: Boolean(accountId),
  });
}

export function useCreateMeterReading(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateMeterReadingInput) =>
      apiClient<MeterReadingDto>(`/households/${householdId}/meter-readings`, {
        method: 'POST',
        body,
      }),
    onSuccess: (_data, body) => {
      void invalidateUtilities(qc, householdId);
      void qc.invalidateQueries({
        queryKey: queryKeys.meterReadings(householdId, body.utilityAccountId),
      });
    },
  });
}
