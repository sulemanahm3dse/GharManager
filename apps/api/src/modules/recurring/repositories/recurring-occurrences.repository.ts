import { Injectable } from '@nestjs/common';
import { Prisma, type RecurringOccurrence, type RecurringOccurrenceStatus } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';
import { toDbDate } from '../../expenses/domain/expense-date';

export const occurrenceInclude = {
  recurringExpense: {
    select: {
      id: true,
      name: true,
      status: true,
      categoryId: true,
      paymentMethodId: true,
      paidByMemberId: true,
      category: { select: { id: true, name: true, archivedAt: true } },
    },
  },
} satisfies Prisma.RecurringOccurrenceInclude;

export type OccurrenceWithRule = Prisma.RecurringOccurrenceGetPayload<{
  include: typeof occurrenceInclude;
}>;

export type OccurrenceRow = RecurringOccurrence;

export type OccurrenceFilters = {
  status?: RecurringOccurrenceStatus;
  from?: string;
  to?: string;
};

function dateRange(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: toDbDate(from) } : {}),
    ...(to ? { lte: toDbDate(to) } : {}),
  };
}

@Injectable()
export class RecurringOccurrencesRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** BR-REC-2: the `(rule, scheduled_date)` key makes generation idempotent (ON CONFLICT DO NOTHING). */
  async createPlanned(
    householdId: string,
    recurringExpenseId: string,
    dates: string[],
    plannedAmount: string,
    db: DbClient = this.prisma,
  ): Promise<number> {
    if (dates.length === 0) return 0;
    const result = await db.recurringOccurrence.createMany({
      data: dates.map((date) => ({
        id: uuidv7(),
        householdId,
        recurringExpenseId,
        scheduledDate: toDbDate(date),
        plannedAmount,
        status: 'PLANNED' as const,
      })),
      skipDuplicates: true,
    });
    return result.count;
  }

  async deletePlannedFrom(
    householdId: string,
    recurringExpenseId: string,
    fromDate: string,
    db: DbClient = this.prisma,
  ): Promise<number> {
    const result = await db.recurringOccurrence.deleteMany({
      where: {
        householdId,
        recurringExpenseId,
        status: 'PLANNED',
        scheduledDate: { gte: toDbDate(fromDate) },
      },
    });
    return result.count;
  }

  /** Upcoming planned occurrences for the given rules, oldest first. */
  listPlannedForRules(
    householdId: string,
    ruleIds: string[],
    fromDate: string,
    db: DbClient = this.prisma,
  ): Promise<OccurrenceRow[]> {
    if (ruleIds.length === 0) return Promise.resolve([]);
    return db.recurringOccurrence.findMany({
      where: {
        householdId,
        recurringExpenseId: { in: ruleIds },
        status: 'PLANNED',
        scheduledDate: { gte: toDbDate(fromDate) },
      },
      orderBy: [{ scheduledDate: 'asc' }, { id: 'asc' }],
    });
  }

  list(
    householdId: string,
    filters: OccurrenceFilters,
    take: number,
    db: DbClient = this.prisma,
  ): Promise<OccurrenceWithRule[]> {
    const scheduledDate = dateRange(filters.from, filters.to);
    return db.recurringOccurrence.findMany({
      where: {
        householdId,
        ...(filters.status ? { status: filters.status } : {}),
        ...(scheduledDate ? { scheduledDate } : {}),
      },
      include: occurrenceInclude,
      orderBy: [{ scheduledDate: 'asc' }, { id: 'asc' }],
      take,
    });
  }

  /** Planned occurrences dated on or before `until`, including overdue ones. */
  listPlannedUntil(
    householdId: string,
    until: string,
    take: number,
    db: DbClient = this.prisma,
  ): Promise<OccurrenceWithRule[]> {
    return db.recurringOccurrence.findMany({
      where: { householdId, status: 'PLANNED', scheduledDate: { lte: toDbDate(until) } },
      include: occurrenceInclude,
      orderBy: [{ scheduledDate: 'asc' }, { id: 'asc' }],
      take,
    });
  }

  countPlannedUntil(householdId: string, until: string, db: DbClient = this.prisma) {
    return db.recurringOccurrence.count({
      where: { householdId, status: 'PLANNED', scheduledDate: { lte: toDbDate(until) } },
    });
  }

  listHouseholdIdsWithPlanned(db: DbClient = this.prisma): Promise<{ householdId: string }[]> {
    return db.recurringOccurrence.findMany({
      where: { status: 'PLANNED', household: { deletedAt: null } },
      select: { householdId: true },
      distinct: ['householdId'],
      take: 500,
    });
  }

  findById(
    householdId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<OccurrenceWithRule | null> {
    return db.recurringOccurrence.findFirst({
      where: { id, householdId },
      include: occurrenceInclude,
    });
  }

  /** BR-CON-1: serializes confirm, skip, and unconfirm; must run inside a transaction. */
  async lockForUpdate(
    householdId: string,
    id: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const rows = await tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`
        SELECT id FROM "recurring_occurrences"
        WHERE id = ${id}::uuid AND household_id = ${householdId}::uuid
        FOR UPDATE
      `,
    );
    return rows.length > 0;
  }

  markConfirmed(
    id: string,
    data: { expenseId: string; resolvedByMemberId: string; resolvedAt: Date },
    db: DbClient = this.prisma,
  ): Promise<OccurrenceWithRule> {
    return db.recurringOccurrence.update({
      where: { id },
      data: { status: 'CONFIRMED', ...data },
      include: occurrenceInclude,
    });
  }

  markSkipped(
    id: string,
    data: { resolvedByMemberId: string; resolvedAt: Date },
    db: DbClient = this.prisma,
  ): Promise<OccurrenceWithRule> {
    return db.recurringOccurrence.update({
      where: { id },
      data: { status: 'SKIPPED', ...data },
      include: occurrenceInclude,
    });
  }

  reopen(id: string, db: DbClient = this.prisma): Promise<OccurrenceWithRule> {
    return db.recurringOccurrence.update({
      where: { id },
      data: { status: 'PLANNED', expenseId: null, resolvedByMemberId: null, resolvedAt: null },
      include: occurrenceInclude,
    });
  }
}
