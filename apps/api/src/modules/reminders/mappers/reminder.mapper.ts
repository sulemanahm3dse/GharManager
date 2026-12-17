import { type Reminder } from '@prisma/client';

export function toReminderDto(r: Reminder) {
  return {
    id: r.id,
    type: r.type,
    title: r.title,
    body: r.body,
    entityType: r.entityType,
    entityId: r.entityId,
    audience: r.audience,
    targetMemberId: r.targetMemberId,
    fireAt: r.fireAt.toISOString(),
    nextFireAt: r.nextFireAt?.toISOString() ?? null,
    recurrence:
      r.recurrenceUnit && r.recurrenceEvery != null
        ? { unit: r.recurrenceUnit, every: r.recurrenceEvery }
        : null,
    leadDays: r.leadDays,
    status: r.status,
    createdByMemberId: r.createdByMemberId,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}
