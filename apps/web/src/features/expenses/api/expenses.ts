import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ExpenseSourceType } from '@gharmanager/shared';
import { apiClient } from '@/lib/api/client';
import { invalidateSpending } from '@/lib/query/invalidation';
import { queryKeys } from '@/lib/query/keys';

type MemberRef = { memberId: string; displayName: string };
type CatalogRef = { id: string; name: string; archived: boolean };

export type ExpenseDto = {
  id: string;
  amount: string;
  expenseDate: string;
  categoryId: string;
  category: CatalogRef;
  paymentMethodId: string | null;
  paymentMethod: CatalogRef | null;
  paidByMemberId: string | null;
  paidBy: MemberRef | null;
  createdByMemberId: string;
  createdBy: MemberRef | null;
  description: string | null;
  notes: string | null;
  sourceType: ExpenseSourceType;
  status: 'ACTIVE' | 'VOID';
  voidedAt: string | null;
  voidReason: string | null;
  attachmentCount: number;
  createdAt: string;
  updatedAt: string;
};

export type ExpenseDetailDto = ExpenseDto & {
  source: { type: ExpenseSourceType; scheduledDate?: string } | null;
};

export type ExpenseListResponse = {
  data: ExpenseDto[];
  page: { nextCursor: string | null; hasMore: boolean };
  totals: { count: number; sum: string };
};

export type ExpenseFilters = {
  from?: string;
  to?: string;
  categoryId?: string;
  status?: 'ACTIVE' | 'VOID' | 'ALL';
};

const PAGE_SIZE = 50;

export function useExpenses(householdId: string, filters: ExpenseFilters) {
  return useInfiniteQuery({
    queryKey: queryKeys.expenseList(householdId, filters),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
      for (const [key, value] of Object.entries(filters)) {
        if (value) params.set(key, value);
      }
      if (pageParam) params.set('cursor', pageParam);
      return apiClient<ExpenseListResponse>(`/households/${householdId}/expenses?${params}`);
    },
    getNextPageParam: (last) => (last.page.hasMore ? last.page.nextCursor : null),
  });
}

export function useExpense(householdId: string, expenseId: string) {
  return useQuery({
    queryKey: queryKeys.expense(householdId, expenseId),
    queryFn: () =>
      apiClient<ExpenseDetailDto>(`/households/${householdId}/expenses/${expenseId}`),
  });
}

export type CreateExpenseBody = {
  amount: string;
  categoryId: string;
  expenseDate: string;
  paymentMethodId?: string;
  paidByMemberId?: string;
  description?: string;
  notes?: string;
  confirmDuplicate?: boolean;
};

export function useCreateExpense(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ body, idempotencyKey }: { body: CreateExpenseBody; idempotencyKey: string }) =>
      apiClient<ExpenseDto>(`/households/${householdId}/expenses`, {
        method: 'POST',
        body,
        idempotencyKey,
      }),
    onSuccess: () => {
      void invalidateSpending(qc, householdId);
    },
  });
}

export type UpdateExpenseBody = {
  amount?: string;
  categoryId?: string;
  expenseDate?: string;
  paymentMethodId?: string | null;
  paidByMemberId?: string | null;
  description?: string | null;
  notes?: string | null;
  updatedAt: string;
};

export function useUpdateExpense(householdId: string, expenseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateExpenseBody) =>
      apiClient<ExpenseDto>(`/households/${householdId}/expenses/${expenseId}`, {
        method: 'PATCH',
        body,
      }),
    onSuccess: () => {
      void invalidateSpending(qc, householdId);
    },
  });
}

export function useVoidExpense(householdId: string, expenseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reason: string) =>
      apiClient<ExpenseDto>(`/households/${householdId}/expenses/${expenseId}/void`, {
        method: 'POST',
        body: { reason },
      }),
    onSuccess: () => {
      void invalidateSpending(qc, householdId);
    },
  });
}
