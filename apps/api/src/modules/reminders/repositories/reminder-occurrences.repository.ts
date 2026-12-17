import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';

const MAX_ATTEMPTS = 5;

@Injectable()
export class ReminderOccurrencesRepository {
  constructor(private readonly prisma: PrismaService) {}

  upsert(
    data: {
      id: string;
      householdId: string;
      reminderId: string;
      scheduledFor: Date;
    },
    db: DbClient = this.prisma,
  ) {
    return db.reminderOccurrence.upsert({
      where: {
        reminderId_scheduledFor: {
          reminderId: data.reminderId,
          scheduledFor: data.scheduledFor,
        },
      },
      create: {
        id: data.id,
        householdId: data.householdId,
        reminderId: data.reminderId,
        scheduledFor: data.scheduledFor,
        status: 'PENDING',
        nextAttemptAt: data.scheduledFor,
      },
      update: {},
    });
  }

  cancelPendingForReminder(reminderId: string, db: DbClient = this.prisma) {
    return db.reminderOccurrence.updateMany({
      where: { reminderId, status: 'PENDING' },
      data: { status: 'CANCELLED', lockedAt: null },
    });
  }

  /** Cancel PENDING occurrences scheduled strictly after `after`. */
  cancelPendingAfter(reminderId: string, after: Date, db: DbClient = this.prisma) {
    return db.reminderOccurrence.updateMany({
      where: {
        reminderId,
        status: 'PENDING',
        scheduledFor: { gt: after },
      },
      data: { status: 'CANCELLED', lockedAt: null },
    });
  }

  listPendingInRange(
    householdId: string,
    from: Date,
    to: Date,
    db: DbClient = this.prisma,
  ) {
    return db.reminderOccurrence.findMany({
      where: {
        householdId,
        status: 'PENDING',
        scheduledFor: { gte: from, lte: to },
        reminder: { type: 'CUSTOM', status: 'ACTIVE' },
      },
      include: {
        reminder: {
          select: {
            id: true,
            title: true,
            type: true,
            status: true,
          },
        },
      },
      orderBy: [{ scheduledFor: 'asc' }],
    });
  }

  /** Stale PROCESSING at 5 attempts become FAILED (doc step 1). */
  failStaleClaims(staleBefore: Date, db: DbClient = this.prisma) {
    return db.reminderOccurrence.updateMany({
      where: {
        status: 'PROCESSING',
        lockedAt: { lt: staleBefore },
        attempts: { gte: MAX_ATTEMPTS },
      },
      data: { status: 'FAILED', lockedAt: null },
    });
  }

  async claimDue(limit: number, staleBefore: Date, db: DbClient = this.prisma) {
    await this.failStaleClaims(staleBefore, db);
    return db.$queryRaw<
      {
        id: string;
        household_id: string;
        reminder_id: string;
        scheduled_for: Date;
      }[]
    >(Prisma.sql`
      WITH cte AS (
        SELECT id FROM "reminder_occurrences"
        WHERE (
          (status = 'PENDING' AND next_attempt_at <= NOW())
          OR (
            status = 'PROCESSING'
            AND locked_at IS NOT NULL
            AND locked_at < ${staleBefore}
            AND attempts < ${MAX_ATTEMPTS}
          )
        )
        ORDER BY next_attempt_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ${limit}
      )
      UPDATE "reminder_occurrences" AS o
      SET status = 'PROCESSING',
          locked_at = NOW(),
          attempts = o.attempts + 1,
          updated_at = NOW()
      FROM cte
      WHERE o.id = cte.id
      RETURNING o.id, o.household_id, o.reminder_id, o.scheduled_for
    `);
  }

  markDelivered(id: string, db: DbClient = this.prisma) {
    return db.reminderOccurrence.update({
      where: { id },
      data: { status: 'DELIVERED', lockedAt: null },
    });
  }

  markCancelled(id: string, lastError?: string, db: DbClient = this.prisma) {
    return db.reminderOccurrence.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        lockedAt: null,
        ...(lastError !== undefined ? { lastError: lastError.slice(0, 500) } : {}),
      },
    });
  }

  async markFailed(id: string, error: string, nextAttemptAt: Date, db: DbClient = this.prisma) {
    const row = await db.reminderOccurrence.findUnique({
      where: { id },
      select: { attempts: true },
    });
    const poison = (row?.attempts ?? 0) >= MAX_ATTEMPTS;
    return db.reminderOccurrence.update({
      where: { id },
      data: {
        status: poison ? 'FAILED' : 'PENDING',
        lastError: error.slice(0, 500),
        ...(poison ? {} : { nextAttemptAt }),
        lockedAt: null,
      },
    });
  }

  findReminder(id: string, db: DbClient = this.prisma) {
    return db.reminder.findUnique({ where: { id } });
  }
}
