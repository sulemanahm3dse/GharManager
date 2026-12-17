import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import { type NotificationListQuery } from '@gharmanager/shared';
import { DomainError } from '../../../common/errors/domain-error';
import { type DbClient } from '../../../common/db/unit-of-work';
import { NotificationsRepository } from '../repositories/notifications.repository';

@Injectable()
export class NotificationsService {
  constructor(private readonly notifications: NotificationsRepository) {}

  async list(userId: string, query: NotificationListQuery) {
    const rows = await this.notifications.list(userId, {
      unread: query.unread,
      householdId: query.householdId,
      cursor: query.cursor,
      limit: query.limit,
    });
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const last = page[page.length - 1];
    return {
      data: page.map((n) => ({
        id: n.id,
        householdId: n.householdId,
        type: n.type,
        title: n.title,
        body: n.body,
        entityType: n.entityType,
        entityId: n.entityId,
        readAt: n.readAt?.toISOString() ?? null,
        createdAt: n.createdAt.toISOString(),
      })),
      page: {
        nextCursor:
          hasMore && last
            ? `${last.createdAt.toISOString()}|${last.id}`
            : null,
        hasMore,
      },
    };
  }

  async unreadCount(userId: string, householdId?: string) {
    const count = await this.notifications.unreadCount(userId, householdId);
    return { count };
  }

  async markRead(userId: string, id: string) {
    const row = await this.notifications.findById(userId, id);
    if (!row) throw DomainError.notFound();
    await this.notifications.markRead(userId, id);
  }

  async markAllRead(userId: string, householdId?: string) {
    await this.notifications.markAllRead(userId, householdId);
  }

  /** Create inbox notification + deliveries; idempotent on dedupeKey or reminderOccurrenceId. */
  async createInbox(
    input: {
      userId: string;
      householdId?: string | null;
      type: string;
      title: string;
      body?: string | null;
      entityType?: string | null;
      entityId?: string | null;
      dedupeKey?: string | null;
      reminderOccurrenceId?: string | null;
      pushEnabled?: boolean;
      emailEnabled?: boolean;
      pushFeature?: boolean;
      emailFeature?: boolean;
    },
    db?: DbClient,
  ) {
    if (input.dedupeKey) {
      const existing = await this.notifications.findByDedupe(
        input.userId,
        input.dedupeKey,
        db,
      );
      if (existing) return existing;
    }

    const id = uuidv7();
    try {
      const notification = await this.notifications.create(
        {
          id,
          userId: input.userId,
          householdId: input.householdId ?? null,
          type: input.type,
          title: input.title,
          body: input.body ?? null,
          entityType: input.entityType ?? null,
          entityId: input.entityId ?? null,
          dedupeKey: input.dedupeKey ?? null,
          reminderOccurrenceId: input.reminderOccurrenceId ?? null,
        },
        db,
      );

      await this.notifications.createDelivery(
        {
          id: uuidv7(),
          notificationId: id,
          channel: 'IN_APP',
          status: 'SENT',
          sentAt: new Date(),
        },
        db,
      );

      const pushStatus =
        input.pushFeature && input.pushEnabled !== false ? 'PENDING' : 'SKIPPED';
      await this.notifications.createDelivery(
        {
          id: uuidv7(),
          notificationId: id,
          channel: 'PUSH',
          status: pushStatus,
          sentAt: pushStatus === 'SKIPPED' ? new Date() : null,
        },
        db,
      );

      const emailStatus =
        input.emailFeature && input.emailEnabled ? 'PENDING' : 'SKIPPED';
      await this.notifications.createDelivery(
        {
          id: uuidv7(),
          notificationId: id,
          channel: 'EMAIL',
          status: emailStatus,
          sentAt: emailStatus === 'SKIPPED' ? new Date() : null,
        },
        db,
      );

      return notification;
    } catch {
      // Unique race on dedupe or occurrence — treat as already created
      if (input.dedupeKey) {
        const existing = await this.notifications.findByDedupe(
          input.userId,
          input.dedupeKey,
          db,
        );
        if (existing) return existing;
      }
      throw DomainError.conflict('CONFLICT', 'Notification already exists');
    }
  }
}
