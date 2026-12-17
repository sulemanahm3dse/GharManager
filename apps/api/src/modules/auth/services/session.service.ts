import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import { ErrorCodes } from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { JwtTokenService } from '../../../common/auth/jwt.service';
import { randomToken, sha256 } from '../../../common/crypto/hash';
import { type DbClient } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { SessionsRepository } from '../repositories/sessions.repository';

const SLIDING_MS = 30 * 24 * 60 * 60 * 1000;
const ABSOLUTE_MS = 90 * 24 * 60 * 60 * 1000;
const GRACE_MS = 10_000;
const MAX_SESSIONS = 20;

@Injectable()
export class SessionService {
  constructor(
    private readonly sessions: SessionsRepository,
    private readonly jwt: JwtTokenService,
    private readonly audit: AuditService,
  ) {}

  async createSession(
    userId: string,
    meta: { userAgent?: string; ipHash?: string },
    db?: DbClient,
  ): Promise<{ accessToken: string; refreshToken: string; sessionId: string }> {
    const active = await this.sessions.countActiveForUser(userId, db);
    if (active >= MAX_SESSIONS) {
      const list = await this.sessions.listActiveForUser(userId, db);
      const oldest = list[list.length - 1];
      if (oldest) await this.sessions.revoke(oldest.id, db);
    }

    const sessionId = uuidv7();
    const refreshToken = randomToken(32);
    const now = new Date();
    await this.sessions.create(
      {
        id: sessionId,
        userId,
        refreshHash: sha256(refreshToken),
        userAgent: meta.userAgent?.slice(0, 255),
        ipHash: meta.ipHash,
        expiresAt: new Date(now.getTime() + SLIDING_MS),
        absoluteExpiresAt: new Date(now.getTime() + ABSOLUTE_MS),
      },
      db,
    );

    return {
      sessionId,
      refreshToken,
      accessToken: this.jwt.signAccess(userId, sessionId),
    };
  }

  async rotateRefresh(
    refreshToken: string,
  ): Promise<{ accessToken: string; refreshToken: string; userId: string }> {
    const hash = sha256(refreshToken);
    let session = await this.sessions.findByRefreshHash(hash);

    if (!session) {
      const previous = await this.sessions.findByPreviousRefreshHash(hash);
      if (previous && !previous.revokedAt) {
        const withinGrace =
          Date.now() - previous.rotatedAt.getTime() <= GRACE_MS;
        if (withinGrace) {
          session = previous;
        } else {
          await this.sessions.revoke(previous.id);
          await this.audit.record({
            actorUserId: previous.userId,
            action: 'SESSION_REUSE_DETECTED',
            entityType: 'user_session',
            entityId: previous.id,
          });
          throw new DomainError(ErrorCodes.SESSION_REVOKED, 'Session revoked', 401);
        }
      }
    }

    if (!session || session.revokedAt) {
      throw new DomainError(ErrorCodes.SESSION_INVALID, 'Session invalid', 401);
    }

    const now = new Date();
    if (session.absoluteExpiresAt < now || session.expiresAt < now) {
      await this.sessions.revoke(session.id);
      throw new DomainError(ErrorCodes.SESSION_INVALID, 'Session expired', 401);
    }

    const nextRefresh = randomToken(32);
    await this.sessions.rotate(session.id, {
      refreshHash: sha256(nextRefresh),
      previousRefreshHash: session.refreshHash,
      expiresAt: new Date(now.getTime() + SLIDING_MS),
      rotatedAt: now,
      lastUsedAt: now,
    });

    return {
      userId: session.userId,
      refreshToken: nextRefresh,
      accessToken: this.jwt.signAccess(session.userId, session.id),
    };
  }

  async revokeSession(sessionId: string, userId: string): Promise<void> {
    const session = await this.sessions.findById(sessionId);
    if (!session || session.userId !== userId) {
      throw DomainError.notFound('Session not found');
    }
    if (!session.revokedAt) {
      await this.sessions.revoke(sessionId);
    }
  }

  async revokeAll(userId: string, exceptId?: string): Promise<void> {
    await this.sessions.revokeAllForUser(userId, exceptId);
  }
}
