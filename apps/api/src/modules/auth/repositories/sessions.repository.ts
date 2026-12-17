import { Injectable } from '@nestjs/common';
import { type UserSession } from '@prisma/client';
import { type DbClient } from '../../../common/db/unit-of-work';
import { PrismaService } from '../../../common/db/prisma.service';

@Injectable()
export class SessionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(
    data: {
      id: string;
      userId: string;
      refreshHash: string;
      userAgent?: string;
      ipHash?: string;
      expiresAt: Date;
      absoluteExpiresAt: Date;
    },
    db: DbClient = this.prisma,
  ): Promise<UserSession> {
    return db.userSession.create({ data });
  }

  findByRefreshHash(refreshHash: string, db: DbClient = this.prisma): Promise<UserSession | null> {
    return db.userSession.findUnique({ where: { refreshHash } });
  }

  findByPreviousRefreshHash(
    previousRefreshHash: string,
    db: DbClient = this.prisma,
  ): Promise<UserSession | null> {
    return db.userSession.findFirst({ where: { previousRefreshHash } });
  }

  findById(id: string, db: DbClient = this.prisma): Promise<UserSession | null> {
    return db.userSession.findUnique({ where: { id } });
  }

  listActiveForUser(userId: string, db: DbClient = this.prisma): Promise<UserSession[]> {
    return db.userSession.findMany({
      where: { userId, revokedAt: null },
      orderBy: { lastUsedAt: 'desc' },
      take: 50,
    });
  }

  countActiveForUser(userId: string, db: DbClient = this.prisma): Promise<number> {
    return db.userSession.count({ where: { userId, revokedAt: null } });
  }

  rotate(
    id: string,
    data: {
      refreshHash: string;
      previousRefreshHash: string;
      expiresAt: Date;
      rotatedAt: Date;
      lastUsedAt: Date;
    },
    db: DbClient = this.prisma,
  ): Promise<UserSession> {
    return db.userSession.update({ where: { id }, data });
  }

  revoke(id: string, db: DbClient = this.prisma): Promise<UserSession> {
    return db.userSession.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
  }

  revokeAllForUser(userId: string, exceptId?: string, db: DbClient = this.prisma) {
    return db.userSession.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      data: { revokedAt: new Date() },
    });
  }
}
