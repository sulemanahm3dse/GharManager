import { Injectable } from '@nestjs/common';
import {
  type Prisma,
  type RecurrenceUnit,
  type Reminder,
  type ReminderAudience,
  type ReminderStatus,
  type ReminderType,
} from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';

@Injectable()
export class RemindersRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(
    householdId: string,
    opts: { from?: Date; to?: Date; type?: ReminderType },
    db: DbClient = this.prisma,
  ) {
    return db.reminder.findMany({
      where: {
        householdId,
        status: { in: ['ACTIVE', 'COMPLETED'] },
        ...(opts.type ? { type: opts.type } : {}),
        ...(opts.from || opts.to
          ? {
              fireAt: {
                ...(opts.from ? { gte: opts.from } : {}),
                ...(opts.to ? { lte: opts.to } : {}),
              },
            }
          : {}),
      },
      orderBy: [{ fireAt: 'asc' }, { id: 'asc' }],
      take: 200,
    });
  }

  findById(
    householdId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<Reminder | null> {
    return db.reminder.findFirst({ where: { id, householdId } });
  }

  findByEntity(
    householdId: string,
    entityType: string,
    entityId: string,
    type: ReminderType,
    db: DbClient = this.prisma,
  ) {
    return db.reminder.findFirst({
      where: { householdId, entityType, entityId, type, status: 'ACTIVE' },
    });
  }

  countActiveCustomForMember(
    householdId: string,
    createdByMemberId: string,
    db: DbClient = this.prisma,
  ) {
    return db.reminder.count({
      where: {
        householdId,
        createdByMemberId,
        type: 'CUSTOM',
        status: 'ACTIVE',
      },
    });
  }

  listActiveCustom(
    householdId: string,
    db: DbClient = this.prisma,
  ): Promise<Reminder[]> {
    return db.reminder.findMany({
      where: { householdId, type: 'CUSTOM', status: 'ACTIVE' },
    });
  }

  listActiveSystem(
    householdId: string,
    db: DbClient = this.prisma,
  ): Promise<Reminder[]> {
    return db.reminder.findMany({
      where: { householdId, status: 'ACTIVE', type: { not: 'CUSTOM' } },
    });
  }

  create(
    data: {
      id: string;
      householdId: string;
      type: ReminderType;
      title: string;
      body?: string | null;
      entityType?: string | null;
      entityId?: string | null;
      audience?: ReminderAudience;
      targetMemberId?: string | null;
      fireAt: Date;
      recurrenceUnit?: RecurrenceUnit | null;
      recurrenceEvery?: number | null;
      leadDays?: number;
      nextFireAt?: Date | null;
      createdByMemberId: string;
    },
    db: DbClient = this.prisma,
  ) {
    return db.reminder.create({
      data: {
        id: data.id,
        householdId: data.householdId,
        type: data.type,
        title: data.title,
        body: data.body ?? null,
        entityType: data.entityType ?? null,
        entityId: data.entityId ?? null,
        audience: data.audience ?? 'HOUSEHOLD',
        targetMemberId: data.targetMemberId ?? null,
        fireAt: data.fireAt,
        recurrenceUnit: data.recurrenceUnit ?? null,
        recurrenceEvery: data.recurrenceEvery ?? null,
        leadDays: data.leadDays ?? 0,
        nextFireAt: data.nextFireAt ?? data.fireAt,
        createdByMemberId: data.createdByMemberId,
      },
    });
  }

  updateFire(
    id: string,
    data: {
      fireAt: Date;
      nextFireAt: Date;
      leadDays?: number;
      title?: string;
      body?: string | null;
    },
    db: DbClient = this.prisma,
  ) {
    return db.reminder.update({ where: { id }, data });
  }

  updateCustom(
    id: string,
    data: Partial<{
      title: string;
      body: string | null;
      fireAt: Date;
      nextFireAt: Date | null;
      audience: ReminderAudience;
      targetMemberId: string | null;
      recurrenceUnit: RecurrenceUnit | null;
      recurrenceEvery: number | null;
    }>,
    db: DbClient = this.prisma,
  ) {
    return db.reminder.update({ where: { id }, data });
  }

  cancel(id: string, db: DbClient = this.prisma) {
    return db.reminder.update({
      where: { id },
      data: { status: 'CANCELLED' satisfies ReminderStatus, nextFireAt: null },
    });
  }

  complete(id: string, db: DbClient = this.prisma) {
    return db.reminder.update({
      where: { id },
      data: { status: 'COMPLETED', nextFireAt: null },
    });
  }
}
