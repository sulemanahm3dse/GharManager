import { type Attachment, type Prisma } from '@prisma/client';
import { type ExpenseSnapshot } from '../domain/expense-changes';
import { fromDbDate } from '../domain/expense-date';
import { type ExpenseDetail, type ExpenseWithRelations } from '../repositories/expenses.repository';

type MemberRef = { id: string; displayName: string | null; user: { fullName: string } };

export function formatMoney(value: Prisma.Decimal | null | undefined): string {
  return value ? value.toFixed(2) : '0.00';
}

export function memberLabel(m: MemberRef): string {
  return m.displayName ?? m.user.fullName;
}

function memberRef(m: MemberRef | null) {
  return m ? { memberId: m.id, displayName: memberLabel(m) } : null;
}

export function toExpenseSnapshot(e: ExpenseWithRelations): ExpenseSnapshot {
  return {
    amount: formatMoney(e.amount),
    categoryId: e.categoryId,
    expenseDate: fromDbDate(e.expenseDate),
    paymentMethodId: e.paymentMethodId,
    paidByMemberId: e.paidByMemberId,
    description: e.description,
    notes: e.notes,
  };
}

export function toExpenseDto(e: ExpenseWithRelations, attachmentCount = 0) {
  return {
    id: e.id,
    amount: formatMoney(e.amount),
    expenseDate: fromDbDate(e.expenseDate),
    categoryId: e.categoryId,
    category: {
      id: e.category.id,
      name: e.category.name,
      archived: e.category.archivedAt !== null,
    },
    paymentMethodId: e.paymentMethodId,
    paymentMethod: e.paymentMethod
      ? {
          id: e.paymentMethod.id,
          name: e.paymentMethod.name,
          archived: e.paymentMethod.archivedAt !== null,
        }
      : null,
    paidByMemberId: e.paidByMemberId,
    paidBy: memberRef(e.paidBy),
    createdByMemberId: e.createdByMemberId,
    createdBy: memberRef(e.createdBy),
    description: e.description,
    notes: e.notes,
    sourceType: e.sourceType,
    status: e.status,
    voidedAt: e.voidedAt?.toISOString() ?? null,
    voidReason: e.voidReason,
    attachmentCount,
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  };
}

export type ExpenseDto = ReturnType<typeof toExpenseDto>;

export function toAttachmentDto(a: Attachment) {
  return {
    id: a.id,
    mimeType: a.mimeType,
    sizeBytes: a.sizeBytes,
    originalFilename: a.originalFilename,
    uploadedBy: a.uploadedByMemberId,
    createdAt: a.createdAt.toISOString(),
  };
}

export function toExpenseSource(e: ExpenseDetail) {
  if (e.sourceType === 'RECURRING' && e.recurringOccurrence) {
    return {
      type: e.sourceType,
      occurrenceId: e.recurringOccurrence.id,
      recurringExpenseId: e.recurringOccurrence.recurringExpenseId,
      scheduledDate: fromDbDate(e.recurringOccurrence.scheduledDate),
    };
  }
  if (e.sourceType === 'GROCERY_TRIP' && e.shoppingList) {
    return { type: e.sourceType, shoppingListId: e.shoppingList.id };
  }
  if (e.sourceType === 'MAINTENANCE' && e.maintenanceCompletion) {
    return {
      type: e.sourceType,
      completionId: e.maintenanceCompletion.id,
      maintenanceTaskId: e.maintenanceCompletion.maintenanceTaskId,
    };
  }
  return e.sourceType === 'MANUAL' ? null : { type: e.sourceType };
}
