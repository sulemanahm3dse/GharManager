import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type PaymentMethodType } from '@gharmanager/shared';
import { apiClient } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';

export type CategoryDto = {
  id: string;
  name: string;
  systemKey: string | null;
  color: string | null;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  archived: boolean;
  archivedAt: string | null;
};

export type PaymentMethodDto = {
  id: string;
  name: string;
  type: PaymentMethodType;
  isActive: boolean;
  archived: boolean;
  archivedAt: string | null;
};

export function useCategories(householdId: string, includeArchived = false) {
  return useQuery({
    queryKey: [...queryKeys.categories(householdId), { includeArchived }],
    queryFn: () =>
      apiClient<{ data: CategoryDto[] }>(
        `/households/${householdId}/expense-categories${includeArchived ? '?includeArchived=true' : ''}`,
      ),
  });
}

export function useCreateCategory(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string }) =>
      apiClient<CategoryDto>(`/households/${householdId}/expense-categories`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.categories(householdId) });
    },
  });
}

export function useUpdateCategory(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      categoryId,
      ...body
    }: {
      categoryId: string;
      name?: string;
      sortOrder?: number;
      isActive?: boolean;
    }) =>
      apiClient<CategoryDto>(`/households/${householdId}/expense-categories/${categoryId}`, {
        method: 'PATCH',
        body,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.categories(householdId) });
    },
  });
}

export function useArchiveCategory(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (categoryId: string) =>
      apiClient<CategoryDto>(
        `/households/${householdId}/expense-categories/${categoryId}/archive`,
        { method: 'POST' },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.categories(householdId) });
    },
  });
}

export function usePaymentMethods(householdId: string, includeArchived = false) {
  return useQuery({
    queryKey: [...queryKeys.paymentMethods(householdId), { includeArchived }],
    queryFn: () =>
      apiClient<{ data: PaymentMethodDto[] }>(
        `/households/${householdId}/payment-methods${includeArchived ? '?includeArchived=true' : ''}`,
      ),
  });
}

export function useCreatePaymentMethod(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; type: PaymentMethodType }) =>
      apiClient<PaymentMethodDto>(`/households/${householdId}/payment-methods`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.paymentMethods(householdId) });
    },
  });
}

export function useUpdatePaymentMethod(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      paymentMethodId,
      ...body
    }: {
      paymentMethodId: string;
      name?: string;
      type?: PaymentMethodType;
      isActive?: boolean;
    }) =>
      apiClient<PaymentMethodDto>(
        `/households/${householdId}/payment-methods/${paymentMethodId}`,
        { method: 'PATCH', body },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.paymentMethods(householdId) });
    },
  });
}

export function useArchivePaymentMethod(householdId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (paymentMethodId: string) =>
      apiClient<PaymentMethodDto>(
        `/households/${householdId}/payment-methods/${paymentMethodId}/archive`,
        { method: 'POST' },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.paymentMethods(householdId) });
    },
  });
}
