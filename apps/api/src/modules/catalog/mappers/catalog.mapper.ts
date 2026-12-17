import { type ExpenseCategory, type PaymentMethod } from '@prisma/client';

export function toCategoryDto(c: ExpenseCategory) {
  return {
    id: c.id,
    name: c.name,
    systemKey: c.systemKey,
    color: c.color,
    icon: c.icon,
    sortOrder: c.sortOrder,
    isActive: c.isActive,
    archived: c.archivedAt !== null,
    archivedAt: c.archivedAt?.toISOString() ?? null,
  };
}

export function toPaymentMethodDto(m: PaymentMethod) {
  return {
    id: m.id,
    name: m.name,
    type: m.type,
    isActive: m.isActive,
    archived: m.archivedAt !== null,
    archivedAt: m.archivedAt?.toISOString() ?? null,
  };
}
