import { type Prisma, type ShoppingList, type ShoppingListItem } from '@prisma/client';
import { fromDbDate } from '../../expenses/domain/expense-date';
import { formatMoney } from '../../expenses/mappers/expense.mapper';
import { computeListTotals } from '../domain/totals';

export function formatQuantity(value: Prisma.Decimal): string {
  const raw = value.toString();
  if (!raw.includes('.')) return raw;
  return raw.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

export function toItemDto(item: ShoppingListItem) {
  return {
    id: item.id,
    name: item.name,
    quantity: formatQuantity(item.quantity),
    unit: item.unit,
    estimatedPrice: item.estimatedPrice ? formatMoney(item.estimatedPrice) : null,
    actualPrice: item.actualPrice ? formatMoney(item.actualPrice) : null,
    isPurchased: item.isPurchased,
    purchasedAt: item.purchasedAt?.toISOString() ?? null,
    sortOrder: item.sortOrder,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export function toListSummaryDto(list: ShoppingList & { items?: ShoppingListItem[] }) {
  const items = list.items ?? [];
  const totals = computeListTotals(items);
  return {
    id: list.id,
    name: list.name,
    status: list.status,
    plannedFor: list.plannedFor ? fromDbDate(list.plannedFor) : null,
    completedAt: list.completedAt?.toISOString() ?? null,
    expenseId: list.expenseId,
    createdByMemberId: list.createdByMemberId,
    itemCount: items.length,
    purchasedCount: items.filter((i) => i.isPurchased).length,
    estimatedTotal: totals.estimatedTotal,
    actualTotal: totals.actualTotal,
    remainingEstimated: totals.remainingEstimated,
    missingEstimateCount: totals.missingEstimateCount,
    createdAt: list.createdAt.toISOString(),
    updatedAt: list.updatedAt.toISOString(),
  };
}

export function toListDetailDto(list: ShoppingList & { items: ShoppingListItem[] }) {
  const totals = computeListTotals(list.items);
  return {
    ...toListSummaryDto(list),
    items: list.items.map(toItemDto),
    estimatedTotal: totals.estimatedTotal,
    actualTotal: totals.actualTotal,
    remainingEstimated: totals.remainingEstimated,
    missingEstimateCount: totals.missingEstimateCount,
  };
}

export type ShoppingListDetailDto = ReturnType<typeof toListDetailDto>;
export type ShoppingListItemDto = ReturnType<typeof toItemDto>;
