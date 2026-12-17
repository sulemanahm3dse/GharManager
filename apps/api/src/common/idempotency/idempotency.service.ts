import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import { ErrorCodes } from '@gharmanager/shared';
import { PrismaService } from '../db/prisma.service';
import { type DbClient } from '../db/unit-of-work';
import { DomainError } from '../errors/domain-error';

export type IdempotencyRecord = {
  key: string;
  userId: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
  responseStatus?: number;
  responseBody?: unknown;
};

@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  hashBody(body: unknown): string {
    const canonical = JSON.stringify(body ?? null);
    return createHash('sha256').update(canonical).digest('hex');
  }

  async begin(
    userId: string,
    route: string,
    key: string,
    requestHash: string,
    householdId?: string,
    db: DbClient = this.prisma,
  ): Promise<'proceed' | IdempotencyRecord> {
    const existing = await db.idempotencyKey.findUnique({
      where: { userId_route_key: { userId, route, key } },
    });

    if (existing) {
      if (existing.expiresAt < new Date()) {
        await db.idempotencyKey.delete({ where: { id: existing.id } });
      } else if (existing.status === 'COMPLETED') {
        if (existing.requestHash !== requestHash) {
          throw DomainError.conflict(
            ErrorCodes.IDEMPOTENCY_KEY_REUSE,
            'Idempotency key was reused with a different body',
          );
        }
        return {
          key,
          userId,
          status: 'COMPLETED',
          responseStatus: existing.responseCode ?? 200,
          responseBody: existing.responseBody,
        };
      } else {
        throw DomainError.conflict(
          ErrorCodes.IDEMPOTENCY_KEY_REUSE,
          'Request with this key is in progress',
        );
      }
    }

    await db.idempotencyKey.create({
      data: {
        id: uuidv7(),
        userId,
        householdId,
        route,
        key,
        requestHash,
        status: 'IN_PROGRESS',
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });

    return 'proceed';
  }

  async complete(
    userId: string,
    route: string,
    key: string,
    responseStatus: number,
    responseBody: unknown,
    db: DbClient = this.prisma,
  ): Promise<void> {
    await db.idempotencyKey.update({
      where: { userId_route_key: { userId, route, key } },
      data: {
        status: 'COMPLETED',
        responseCode: responseStatus,
        responseBody: responseBody as object,
      },
    });
  }
}
