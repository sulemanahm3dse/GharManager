import { type RecurringOccurrence } from '@prisma/client';
import { fromDbDate } from '../../expenses/domain/expense-date';
import { formatMoney, memberLabel } from '../../expenses/mappers/expense.mapper';
import { type RecurrenceSchedule } from '../domain/recurrence';
import { type RuleWithRelations } from '../repositories/recurring-expenses.repository';
import { type OccurrenceWithRule } from '../repositories/recurring-occurrences.repository';

export function toSchedule(r: RuleWithRelations): RecurrenceSchedule {
  return {
    frequency: r.frequency,
    intervalCount: r.intervalCount,
    dayOfMonth: r.dayOfMonth,
    weekday: r.weekday,
    startDate: fromDbDate(r.startDate),
    endDate: r.endDate ? fromDbDate(r.endDate) : null,
  };
}

export function toRuleSnapshot(r: RuleWithRelations) {
  return {
    name: r.name,
    categoryId: r.categoryId,
    paymentMethodId: r.paymentMethodId,
    paidByMemberId: r.paidByMemberId,
    amount: formatMoney(r.amount),
    autoConfirm: r.autoConfirm,
    status: r.status,
    ...toSchedule(r),
  };
}

export function toRuleDto(r: RuleWithRelations, next: RecurringOccurrence[] = []) {
  return {
    id: r.id,
    name: r.name,
    categoryId: r.categoryId,
    category: { id: r.category.id, name: r.category.name, archived: r.category.archivedAt !== null },
    amount: formatMoney(r.amount),
    ...toSchedule(r),
    autoConfirm: r.autoConfirm,
    paymentMethodId: r.paymentMethodId,
    paymentMethod: r.paymentMethod
      ? {
          id: r.paymentMethod.id,
          name: r.paymentMethod.name,
          archived: r.paymentMethod.archivedAt !== null,
        }
      : null,
    paidByMemberId: r.paidByMemberId,
    paidBy: r.paidBy ? { memberId: r.paidBy.id, displayName: memberLabel(r.paidBy) } : null,
    status: r.status,
    nextOccurrences: next.map((o) => ({
      id: o.id,
      scheduledDate: fromDbDate(o.scheduledDate),
      plannedAmount: formatMoney(o.plannedAmount),
    })),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export function toOccurrenceDto(o: OccurrenceWithRule) {
  const rule = o.recurringExpense;
  return {
    id: o.id,
    ruleId: rule.id,
    ruleName: rule.name,
    ruleStatus: rule.status,
    scheduledDate: fromDbDate(o.scheduledDate),
    plannedAmount: formatMoney(o.plannedAmount),
    status: o.status,
    expenseId: o.expenseId,
    category: {
      id: rule.category.id,
      name: rule.category.name,
      archived: rule.category.archivedAt !== null,
    },
    resolvedByMemberId: o.resolvedByMemberId,
    resolvedAt: o.resolvedAt?.toISOString() ?? null,
    updatedAt: o.updatedAt.toISOString(),
  };
}

export type OccurrenceDto = ReturnType<typeof toOccurrenceDto>;
