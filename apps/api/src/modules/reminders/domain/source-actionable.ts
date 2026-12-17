/** A43: occurrence dropped when picked up more than 48 hours late. */
export const EXPIRED_LAST_ERROR = 'EXPIRED';
export const EXPIRED_AFTER_MS = 48 * 60 * 60 * 1000;

const OWNER_ADMIN_TYPES = new Set([
  'UTILITY_BILL_DUE',
  'RECURRING_EXPENSE',
  'RENT',
  'STAFF_SALARY',
]);

export function isOccurrenceExpired(scheduledFor: Date, now: Date): boolean {
  return now.getTime() - scheduledFor.getTime() > EXPIRED_AFTER_MS;
}

export function isOpenBillStatus(status: string): boolean {
  return status === 'OPEN' || status === 'PARTIALLY_PAID';
}

export function isPlannedOccurrenceStatus(status: string): boolean {
  return status === 'PLANNED';
}

export function isPendingTaskStatus(status: string): boolean {
  return status === 'PENDING';
}

export function isOpenPlannedList(status: string, plannedFor: unknown): boolean {
  return status === 'OPEN' && plannedFor != null;
}

/** A38: bills/recurring/rent/salary → OWNER+ADMIN; maintenance/grocery → all; custom → audience. */
export function filterRecipientsA38<T extends { id: string; role: string }>(
  reminder: {
    type: string;
    audience: string;
    targetMemberId: string | null;
  },
  members: T[],
): T[] {
  if (reminder.type === 'CUSTOM') {
    if (reminder.audience === 'MEMBER' && reminder.targetMemberId) {
      return members.filter((m) => m.id === reminder.targetMemberId);
    }
    return members;
  }
  if (OWNER_ADMIN_TYPES.has(reminder.type)) {
    return members.filter((m) => m.role === 'OWNER' || m.role === 'ADMIN');
  }
  return members;
}
