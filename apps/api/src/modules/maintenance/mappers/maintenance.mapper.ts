import { type MaintenanceCompletion, type MaintenanceTask } from '@prisma/client';
import { fromDbDate } from '../../expenses/domain/expense-date';
import { formatMoney } from '../../expenses/mappers/expense.mapper';
import { daysUntil, isOverdue } from '../domain/next-due';

export function toRecurrenceDto(task: MaintenanceTask) {
  if (!task.recurrenceUnit || task.recurrenceEvery == null || !task.recurrenceBasis) {
    return null;
  }
  return {
    unit: task.recurrenceUnit,
    every: task.recurrenceEvery,
    basis: task.recurrenceBasis,
    anchorDay: task.recurrenceAnchorDay,
  };
}

export function toCompletionDto(c: MaintenanceCompletion) {
  return {
    id: c.id,
    maintenanceTaskId: c.maintenanceTaskId,
    completedOn: fromDbDate(c.completedOn),
    actualCost: c.actualCost != null ? formatMoney(c.actualCost) : null,
    expenseId: c.expenseId,
    notes: c.notes,
    previousDueDate: fromDbDate(c.previousDueDate),
    status: c.status,
    voidedAt: c.voidedAt?.toISOString() ?? null,
    voidReason: c.voidReason,
    completedByMemberId: c.completedByMemberId,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

export function toTaskDto(task: MaintenanceTask, today: string) {
  const dueDate = fromDbDate(task.dueDate);
  return {
    id: task.id,
    title: task.title,
    category: task.category,
    description: task.description,
    dueDate,
    estimatedCost: task.estimatedCost != null ? formatMoney(task.estimatedCost) : null,
    status: task.status,
    recurrence: toRecurrenceDto(task),
    isOverdue: isOverdue(task.status, dueDate, today),
    nextDueIn: task.status === 'PENDING' ? daysUntil(dueDate, today) : null,
    createdByMemberId: task.createdByMemberId,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

export function toTaskDetailDto(
  task: MaintenanceTask & { completions?: MaintenanceCompletion[] },
  today: string,
) {
  const completions = [...(task.completions ?? [])].sort(
    (a, b) => b.completedOn.getTime() - a.completedOn.getTime() || b.createdAt.getTime() - a.createdAt.getTime(),
  );
  return {
    ...toTaskDto(task, today),
    completions: completions.map(toCompletionDto),
  };
}

export type MaintenanceTaskDto = ReturnType<typeof toTaskDto>;
export type MaintenanceCompletionDto = ReturnType<typeof toCompletionDto>;
