import { Injectable } from '@nestjs/common';
import {
  ErrorCodes,
  type ChangePasswordSchema,
  type DeleteAccountInput,
  isWeakPassword,
} from '@gharmanager/shared';
import { type z } from 'zod';
import { AuditService } from '../../../common/audit/audit.service';
import { hashPassword, verifyPassword } from '../../../common/crypto/hash';
import { UnitOfWork } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { AuthService } from '../../auth/services/auth.service';
import { SessionService } from '../../auth/services/session.service';
import { toUserPublic } from '../../auth/mappers/user.mapper';
import { UsersRepository } from '../../auth/repositories/users.repository';
import { SessionsRepository } from '../../auth/repositories/sessions.repository';
import { HouseholdsRepository } from '../../households/repositories/households.repository';

type ChangePassword = z.infer<typeof ChangePasswordSchema>;

@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly sessionsRepo: SessionsRepository,
    private readonly sessions: SessionService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly households: HouseholdsRepository,
    private readonly uow: UnitOfWork,
  ) {}

  async me(userId: string, sessionId?: string) {
    const user = await this.users.findById(userId);
    if (!user) throw DomainError.notFound();
    const households = await this.auth.listHouseholdSummaries(userId);
    return {
      user: toUserPublic(user),
      households,
      deletionScheduledFor: user.deletionScheduledAt?.toISOString(),
      currentSessionId: sessionId,
    };
  }

  async updateProfile(
    userId: string,
    data: { fullName?: string; phone?: string | null; locale?: string },
  ) {
    const user = await this.users.updateProfile(userId, data);
    await this.audit.record({
      actorUserId: userId,
      action: 'USER_PROFILE_UPDATED',
      entityType: 'user',
      entityId: userId,
      after: data,
    });
    return toUserPublic(user);
  }

  async changePassword(userId: string, sessionId: string, body: ChangePassword) {
    const user = await this.users.findById(userId);
    if (!user) throw DomainError.notFound();

    const ok = await verifyPassword(user.passwordHash, body.currentPassword);
    if (!ok) {
      throw new DomainError(ErrorCodes.REAUTH_REQUIRED, 'Current password incorrect', 403);
    }
    if (isWeakPassword(body.newPassword, user.email)) {
      throw new DomainError(ErrorCodes.WEAK_PASSWORD, 'Password is too weak', 422);
    }

    const passwordHash = await hashPassword(body.newPassword);
    await this.users.updatePassword(userId, passwordHash);
    await this.sessions.revokeAll(userId, sessionId);
    await this.audit.record({
      actorUserId: userId,
      action: 'PASSWORD_CHANGED',
      entityType: 'user',
      entityId: userId,
    });
  }

  async listSessions(userId: string, currentSessionId?: string) {
    const rows = await this.sessionsRepo.listActiveForUser(userId);
    return {
      data: rows.map((s) => ({
        id: s.id,
        userAgent: s.userAgent,
        createdAt: s.createdAt.toISOString(),
        lastUsedAt: s.lastUsedAt.toISOString(),
        current: s.id === currentSessionId,
      })),
    };
  }

  async revokeSession(userId: string, sessionId: string) {
    await this.sessions.revokeSession(sessionId, userId);
  }

  /** USR-08: 7-day cooling-off; soft-deletes sole-owned households when confirmed. */
  async requestDeletion(userId: string, body: DeleteAccountInput) {
    const user = await this.users.findById(userId);
    if (!user) throw DomainError.notFound();
    if (!(await verifyPassword(user.passwordHash, body.password))) {
      throw new DomainError(ErrorCodes.REAUTH_REQUIRED, 'Password required', 403);
    }

    const owned = await this.households.listOwnedWithMemberCounts(userId);
    const shared = owned.filter((h) => h.otherActiveMembers > 0);
    if (shared.length > 0) {
      throw new DomainError(
        ErrorCodes.OWNS_SHARED_HOUSEHOLD,
        'Transfer ownership of shared households first',
        409,
        {
          households: shared.map((h) => ({ id: h.householdId, name: h.name })),
        },
      );
    }

    const soleOwned = owned.filter((h) => h.otherActiveMembers === 0);
    if (soleOwned.length > 0 && !body.deleteSoleHouseholds) {
      throw new DomainError(
        ErrorCodes.CONFIRM_HOUSEHOLD_DELETION,
        'Confirm deletion of solely owned households',
        422,
        {
          households: soleOwned.map((h) => ({ id: h.householdId, name: h.name })),
        },
      );
    }

    const scheduledFor = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const purgeAfter = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await this.uow.run(async (tx) => {
      await this.users.scheduleDeletion(userId, scheduledFor, tx);
      if (body.deleteSoleHouseholds) {
        const deletedAt = new Date();
        for (const h of soleOwned) {
          await this.households.update(
            h.householdId,
            { deletedAt, purgeAfter },
            tx,
          );
        }
      }
      await this.audit.record(
        {
          actorUserId: userId,
          action: 'ACCOUNT_DELETION_SCHEDULED',
          entityType: 'user',
          entityId: userId,
          after: { scheduledFor: scheduledFor.toISOString() },
        },
        tx,
      );
    });

    return { scheduledFor: scheduledFor.toISOString() };
  }

  /** USR-09 */
  async cancelDeletion(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw DomainError.notFound();
    if (user.status !== 'PENDING_DELETION') {
      throw new DomainError(
        ErrorCodes.NOT_PENDING_DELETION,
        'Account is not pending deletion',
        409,
      );
    }
    const updated = await this.users.cancelDeletion(userId);
    await this.audit.record({
      actorUserId: userId,
      action: 'ACCOUNT_DELETION_CANCELLED',
      entityType: 'user',
      entityId: userId,
    });
    return toUserPublic(updated);
  }
}
