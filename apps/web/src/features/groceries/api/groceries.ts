import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type AddShoppingListItemsInput,
  type CompleteShoppingListInput,
  type CreateShoppingListInput,
  type ReopenShoppingListInput,
  type ShoppingListStatus,
  type UpdateShoppingListInput,
  type UpdateShoppingListItemInput,
} from '@gharmanager/shared';
import { apiClient } from '@/lib/api/client';
import { invalidateSpending } from '@/lib/query/invalidation';
import { queryKeys } from '@/lib/query/keys';

export type ShoppingListItemDto = {
  id: string;
  name: string;
  quantity: string;
  unit: string | null;
  estimatedPrice: string | null;
  actualPrice: string | null;
  isPurchased: boolean;
  purchasedAt: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type ShoppingListDto = {
  id: string;
  name: string;
  status: ShoppingListStatus;
  plannedFor: string | null;
  completedAt: string | null;
  expenseId: string | null;
  createdByMemberId: string;
  itemCount: number;
  purchasedCount: number;
  estimatedTotal: string;
  actualTotal: string;
  remainingEstimated: string;
  missingEstimateCount: number;
  createdAt: string;
  updatedAt: string;
  items?: ShoppingListItemDto[];
};

export type ShoppingListDetailDto = ShoppingListDto & {
  items: ShoppingListItemDto[];
};

export type CompleteTripResult = {
  list: ShoppingListDetailDto;
  expense: { id: string; amount: string };
  itemSum: string;
  difference: string;
  carriedOverListId: string | null;
};

export type FrequentItemDto = {
  name: string;
  normalizedName: string;
  quantity: string;
  unit: string | null;
  actualPrice: string | null;
  listCount: number;
};

function invalidateGroceries(qc: ReturnType<typeof useQueryClient>, householdId: string) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.groceries(householdId) }),
    qc.invalidateQueries({ queryKey: queryKeys.dashboard(householdId) }),
    qc.invalidateQueries({ queryKey: [...queryKeys.household(householdId), 'calendar'] }),
  ]);
}

export function useShoppingLists(householdId: string, status?: ShoppingListStatus) {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  const qs = params.toString();
  return useQuery({
    queryKey: queryKeys.shoppingLists(householdId, status),
    queryFn: () =>
      apiClient<{ data: ShoppingListDto[]; meta: { openCount: number; openLimit: number } }>(
        `/households/${householdId}/shopping-lists${qs ? `?${qs}` : ''}`,
      ),
  });
}

export function useShoppingList(householdId: string, listId: string) {
  return useQuery({
    queryKey: queryKeys.shoppingList(householdId, listId),
    queryFn: () =>
      apiClient<ShoppingListDetailDto>(`/households/${householdId}/shopping-lists/${listId}`),
  });
}

export function useCreateShoppingList(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateShoppingListInput) =>
      apiClient<ShoppingListDetailDto>(`/households/${householdId}/shopping-lists`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => void invalidateGroceries(qc, householdId),
  });
}

export function useUpdateShoppingList(householdId: string, listId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateShoppingListInput) =>
      apiClient<ShoppingListDetailDto>(`/households/${householdId}/shopping-lists/${listId}`, {
        method: 'PATCH',
        body,
      }),
    onSuccess: () => void invalidateGroceries(qc, householdId),
  });
}

export function useDeleteShoppingList(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (listId: string) =>
      apiClient<void>(`/households/${householdId}/shopping-lists/${listId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => void invalidateGroceries(qc, householdId),
  });
}

export function useAddShoppingListItems(householdId: string, listId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: AddShoppingListItemsInput) =>
      apiClient<ShoppingListDetailDto>(
        `/households/${householdId}/shopping-lists/${listId}/items`,
        { method: 'POST', body },
      ),
    onSuccess: () => void invalidateGroceries(qc, householdId),
  });
}

export function useUpdateShoppingListItem(householdId: string, listId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      itemId,
      body,
    }: {
      itemId: string;
      body: UpdateShoppingListItemInput;
    }) =>
      apiClient<{
        item: ShoppingListItemDto;
        estimatedTotal: string;
        actualTotal: string;
        remainingEstimated: string;
        missingEstimateCount: number;
      }>(`/households/${householdId}/shopping-lists/${listId}/items/${itemId}`, {
        method: 'PATCH',
        body,
      }),
    onSuccess: () => void invalidateGroceries(qc, householdId),
  });
}

export function useRemoveShoppingListItem(householdId: string, listId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      apiClient<ShoppingListDetailDto>(
        `/households/${householdId}/shopping-lists/${listId}/items/${itemId}`,
        { method: 'DELETE' },
      ),
    onSuccess: () => void invalidateGroceries(qc, householdId),
  });
}

export function useCompleteShoppingList(householdId: string, listId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      body,
      idempotencyKey,
    }: {
      body: CompleteShoppingListInput;
      idempotencyKey: string;
    }) =>
      apiClient<CompleteTripResult>(
        `/households/${householdId}/shopping-lists/${listId}/complete`,
        { method: 'POST', body, idempotencyKey },
      ),
    onSuccess: async () => {
      await invalidateGroceries(qc, householdId);
      await invalidateSpending(qc, householdId);
    },
  });
}

export function useReopenShoppingList(householdId: string, listId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ReopenShoppingListInput) =>
      apiClient<ShoppingListDetailDto>(
        `/households/${householdId}/shopping-lists/${listId}/reopen`,
        { method: 'POST', body },
      ),
    onSuccess: async () => {
      await invalidateGroceries(qc, householdId);
      await invalidateSpending(qc, householdId);
    },
  });
}

export function useArchiveShoppingList(householdId: string, listId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiClient<ShoppingListDetailDto>(
        `/households/${householdId}/shopping-lists/${listId}/archive`,
        { method: 'POST' },
      ),
    onSuccess: () => void invalidateGroceries(qc, householdId),
  });
}

export function useFrequentGroceryItems(householdId: string) {
  return useQuery({
    queryKey: queryKeys.frequentGroceryItems(householdId),
    queryFn: () =>
      apiClient<{ data: FrequentItemDto[] }>(
        `/households/${householdId}/groceries/frequent-items`,
      ),
  });
}
