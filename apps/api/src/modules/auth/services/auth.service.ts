import { Inject, Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import {
  ErrorCodes,
  type LoginBody,
  type RegisterBody,
  type HouseholdSummary,
} from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  randomToken,
  sha256,
  verifyPassword,
} from '../../../common/crypto/hash';
import { UnitOfWork } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { AppConfigService } from '../../../config/app-config.service';
import { MAIL_SERVICE, type MailService } from '../../../infrastructure/mail/mail.port';
import { assertStrongPassword } from '../domain/password-policy';
import { toUserPublic } from '../mappers/user.mapper';
import { AuthTokensRepository } from '../repositories/auth-tokens.repository';
import { UsersRepository } from '../repositories/users.repository';
import { SessionService } from './session.service';
import { HouseholdsRepository } from '../../households/repositories/households.repository';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersRepository,
    private readonly tokens: AuthTokensRepository,
    private readonly sessions: SessionService,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
    private readonly households: HouseholdsRepository,
    @Inject(MAIL_SERVICE) private readonly mail: MailService,
  ) {}

  async register(
    body: RegisterBody,
    meta: { userAgent?: string; ipHash?: string },
  ) {
    try {
      assertStrongPassword(body.password, body.email);
    } catch {
      throw new DomainError(ErrorCodes.WEAK_PASSWORD, 'Password is too weak', 422);
    }

    const passwordHash = await hashPassword(body.password);
    const userId = uuidv7();

    try {
      const result = await this.uow.run(async (tx) => {
        const user = await this.users.create(
          {
            id: userId,
            email: body.email,
            passwordHash,
            fullName: body.fullName,
            termsAcceptedAt: new Date(),
          },
          tx,
        );
        const session = await this.sessions.createSession(user.id, meta, tx);
        await this.audit.record(
          {
            actorUserId: user.id,
            action: 'USER_REGISTERED',
            entityType: 'user',
            entityId: user.id,
          },
          tx,
        );
        return { user, session };
      });

      if (this.config.features.email && this.mail.isConfigured()) {
        void this.sendVerifyEmail(result.user.id, result.user.email);
      }

      return {
        user: toUserPublic(result.user),
        households: [] as HouseholdSummary[],
        ...result.session,
      };
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') {
        throw new DomainError(ErrorCodes.EMAIL_TAKEN, 'Email already registered', 409);
      }
      throw err;
    }
  }

  async login(body: LoginBody, meta: { userAgent?: string; ipHash?: string }) {
    const user = await this.users.findByEmail(body.email);
    const hash = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
    const ok = await verifyPassword(hash, body.password);

    if (!user || !ok) {
      throw new DomainError(ErrorCodes.INVALID_CREDENTIALS, 'Invalid email or password', 401);
    }
    if (user.status === 'DELETED') {
      throw new DomainError(ErrorCodes.ACCOUNT_DISABLED, 'Account disabled', 403);
    }

    const session = await this.sessions.createSession(user.id, meta);
    const households = await this.listHouseholdSummaries(user.id);

    return {
      user: toUserPublic(user),
      households,
      ...session,
    };
  }

  async refresh(refreshToken: string | undefined) {
    if (!refreshToken) {
      throw new DomainError(ErrorCodes.SESSION_INVALID, 'Session invalid', 401);
    }
    return this.sessions.rotateRefresh(refreshToken);
  }

  async logout(sessionId: string, userId: string) {
    await this.sessions.revokeSession(sessionId, userId);
  }

  async logoutAll(userId: string) {
    await this.sessions.revokeAll(userId);
  }

  async requestPasswordReset(email: string) {
    if (!this.config.features.email || !this.mail.isConfigured()) {
      throw new DomainError(
        ErrorCodes.FEATURE_UNAVAILABLE,
        'Email is not configured',
        503,
      );
    }

    const user = await this.users.findByEmail(email);
    if (user && user.status !== 'DELETED') {
      await this.tokens.invalidateOpenTokens(user.id, 'PASSWORD_RESET');
      const raw = randomToken(32);
      await this.tokens.create({
        id: uuidv7(),
        userId: user.id,
        type: 'PASSWORD_RESET',
        tokenHash: sha256(raw),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });
      await this.mail.send({
        to: user.email,
        subject: 'Reset your GharManager password',
        text: `Use this token to reset your password (expires in 1 hour): ${raw}\nOr open ${this.config.webOrigin}/reset-password?token=${raw}`,
      });
    }
  }

  async confirmPasswordReset(token: string, newPassword: string) {
    try {
      assertStrongPassword(newPassword);
    } catch {
      throw new DomainError(ErrorCodes.WEAK_PASSWORD, 'Password is too weak', 422);
    }

    const row = await this.tokens.findByHash(sha256(token));
    if (
      !row ||
      row.type !== 'PASSWORD_RESET' ||
      row.usedAt ||
      row.expiresAt < new Date()
    ) {
      throw new DomainError(
        ErrorCodes.TOKEN_INVALID_OR_EXPIRED,
        'Token invalid or expired',
        400,
      );
    }

    const passwordHash = await hashPassword(newPassword);
    await this.uow.run(async (tx) => {
      await this.tokens.markUsed(row.id, tx);
      await this.users.updatePassword(row.userId, passwordHash, tx);
      await this.sessions.revokeAll(row.userId, undefined);
      await this.audit.record(
        {
          actorUserId: row.userId,
          action: 'PASSWORD_RESET',
          entityType: 'user',
          entityId: row.userId,
        },
        tx,
      );
    });
  }

  async requestEmailVerify(userId: string) {
    if (!this.config.features.email || !this.mail.isConfigured()) {
      throw new DomainError(
        ErrorCodes.FEATURE_UNAVAILABLE,
        'Email is not configured',
        503,
      );
    }
    const user = await this.users.findById(userId);
    if (!user) throw DomainError.notFound();
    if (user.emailVerifiedAt) {
      throw new DomainError(ErrorCodes.ALREADY_VERIFIED, 'Email already verified', 409);
    }
    await this.sendVerifyEmail(user.id, user.email);
  }

  async confirmEmailVerify(token: string) {
    const row = await this.tokens.findByHash(sha256(token));
    if (
      !row ||
      row.type !== 'EMAIL_VERIFY' ||
      row.usedAt ||
      row.expiresAt < new Date()
    ) {
      throw new DomainError(
        ErrorCodes.TOKEN_INVALID_OR_EXPIRED,
        'Token invalid or expired',
        400,
      );
    }
    await this.uow.run(async (tx) => {
      await this.tokens.markUsed(row.id, tx);
      await this.users.markEmailVerified(row.userId, tx);
    });
  }

  async listHouseholdSummaries(userId: string): Promise<HouseholdSummary[]> {
    return this.households.listSummariesForUser(userId);
  }

  private async sendVerifyEmail(userId: string, email: string) {
    await this.tokens.invalidateOpenTokens(userId, 'EMAIL_VERIFY');
    const raw = randomToken(32);
    await this.tokens.create({
      id: uuidv7(),
      userId,
      type: 'EMAIL_VERIFY',
      tokenHash: sha256(raw),
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
    });
    await this.mail.send({
      to: email,
      subject: 'Verify your GharManager email',
      text: `Verify your email: ${this.config.webOrigin}/verify-email?token=${raw}`,
    });
  }
}
