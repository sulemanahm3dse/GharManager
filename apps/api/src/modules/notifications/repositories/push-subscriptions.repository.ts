import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';

@Injectable()
export class PushSubscriptionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  upsert(
    data: {
      id: string;
      userId: string;
      endpoint: string;
      p256dh: string;
      auth: string;
      userAgent?: string | null;
    },
    db: DbClient = this.prisma,
  ) {
    return db.pushSubscription.upsert({
      where: { endpoint: data.endpoint },
      create: {
        id: data.id,
        userId: data.userId,
        endpoint: data.endpoint,
        p256dh: data.p256dh,
        auth: data.auth,
        userAgent: data.userAgent ?? null,
      },
      update: {
        userId: data.userId,
        p256dh: data.p256dh,
        auth: data.auth,
        userAgent: data.userAgent ?? null,
        revokedAt: null,
      },
    });
  }

  findOwned(userId: string, id: string, db: DbClient = this.prisma) {
    return db.pushSubscription.findFirst({ where: { id, userId, revokedAt: null } });
  }

  revoke(id: string, db: DbClient = this.prisma) {
    return db.pushSubscription.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
  }
}
