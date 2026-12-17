import { Injectable } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';

@Injectable()
export class NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(
    userId: string,
    opts: { unread?: boolean; householdId?: string; cursor?: string; limit: number },
    db: DbClient = this.prisma,
  ) {
    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(opts.unread ? { readAt: null } : {}),
      ...(opts.householdId ? { householdId: opts.householdId } : {}),
      ...(opts.cursor
        ? {
            OR: [
              { createdAt: { lt: new Date(opts.cursor) } },
              // cursor is ISO createdAt|id
            ],
          }
        : {}),
    };

    let cursorCreatedAt: Date | undefined;
    let cursorId: string | undefined;
    if (opts.cursor?.includes('|')) {
      const [iso, id] = opts.cursor.split('|');
      cursorCreatedAt = new Date(iso!);
      cursorId = id;
      where.OR = [
        { createdAt: { lt: cursorCreatedAt } },
        { createdAt: cursorCreatedAt, id: { lt: cursorId } },
      ];
    }

    return db.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: opts.limit + 1,
    });
  }

  unreadCount(userId: string, householdId?: string, db: DbClient = this.prisma) {
    return db.notification.count({
      where: { userId, readAt: null, ...(householdId ? { householdId } : {}) },
    });
  }

  findById(userId: string, id: string, db: DbClient = this.prisma) {
    return db.notification.findFirst({ where: { id, userId } });
  }

  markRead(userId: string, id: string, db: DbClient = this.prisma) {
    return db.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  markAllRead(userId: string, householdId?: string, db: DbClient = this.prisma) {
    return db.notification.updateMany({
      where: { userId, readAt: null, ...(householdId ? { householdId } : {}) },
      data: { readAt: new Date() },
    });
  }

  create(
    data: {
      id: string;
      userId: string;
      householdId?: string | null;
      type: string;
      title: string;
      body?: string | null;
      entityType?: string | null;
      entityId?: string | null;
      dedupeKey?: string | null;
      data?: Prisma.InputJsonValue;
      reminderOccurrenceId?: string | null;
    },
    db: DbClient = this.prisma,
  ) {
    return db.notification.create({ data });
  }

  findByDedupe(userId: string, dedupeKey: string, db: DbClient = this.prisma) {
    return db.notification.findFirst({ where: { userId, dedupeKey } });
  }

  createDelivery(
    data: {
      id: string;
      notificationId: string;
      channel: 'IN_APP' | 'PUSH' | 'EMAIL';
      status: 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';
      sentAt?: Date | null;
    },
    db: DbClient = this.prisma,
  ) {
    return db.notificationDelivery.create({ data });
  }
}
