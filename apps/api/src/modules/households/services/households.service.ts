import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import { ErrorCodes, type MemberRole } from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { IdempotencyService } from '../../../common/idempotency/idempotency.service';
import { randomToken, sha256, verifyPassword } from '../../../common/crypto/hash';
import { UnitOfWork } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { type HouseholdContext } from '../../../common/context/household-context';
import { AppConfigService } from '../../../config/app-config.service';
import { UsersRepository } from '../../auth/repositories/users.repository';
import { HouseholdCatalogSeed } from '../../catalog/seed/household-catalog.seed';
import { canGrantRole, canRemoveMember, canRevokeInvite } from '../domain/invite-policy';
import { HouseholdsRepository } from '../repositories/households.repository';
import { InvitationsRepository } from '../repositories/invitations.repository';
import { Inject } from '@nestjs/common';
import { MAIL_SERVICE, type MailService } from '../../../infrastructure/mail/mail.port';

const MAX_OWNED = 5;
const MAX_MEMBERSHIPS = 10;
const MAX_MEMBERS = 50;

@Injectable()
export class HouseholdsService {
  constructor(
    private readonly households: HouseholdsRepository,
    private readonly invitations: InvitationsRepository,
    private readonly users: UsersRepository,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly config: AppConfigService,
    private readonly catalogSeed: HouseholdCatalogSeed,
    @Inject(MAIL_SERVICE) private readonly mail: MailService,
  ) {}

  async create(userId: string, name: string, idempotencyKey?: string) {
    if (!idempotencyKey) {
      throw new DomainError(
        ErrorCodes.IDEMPOTENCY_KEY_REQUIRED,
        'Idempotency-Key required',
        400,
      );
    }

    const route = 'POST /households';
    const requestHash = this.idempotency.hashBody({ name });
    const begin = await this.idempotency.begin(userId, route, idempotencyKey, requestHash);
    if (begin !== 'proceed') {
      return begin.responseBody;
    }

    const owned = await this.households.countOwnedActive(userId);
    const memberships = await this.households.countMembershipsActive(userId);
    if (owned >= MAX_OWNED || memberships >= MAX_MEMBERSHIPS) {
      throw new DomainError(
        ErrorCodes.HOUSEHOLD_LIMIT_REACHED,
        'Household limit reached',
        409,
      );
    }

    const user = await this.users.findById(userId);
    if (!user) throw DomainError.notFound();

    const householdId = uuidv7();
    const memberId = uuidv7();

    const result = await this.uow.run(async (tx) => {
      const household = await this.households.create(
        { id: householdId, name, createdByUserId: userId },
        tx,
      );
      await this.households.createMember(
        {
          id: memberId,
          householdId,
          userId,
          role: 'OWNER',
          displayName: user.fullName,
        },
        tx,
      );
      await this.catalogSeed.seedForHousehold(householdId, tx);
      await this.audit.record(
        {
          householdId,
          actorUserId: userId,
          action: 'HOUSEHOLD_CREATED',
          entityType: 'household',
          entityId: householdId,
          after: { name },
        },
        tx,
      );
      const summary = {
        id: household.id,
        name: household.name,
        role: 'OWNER' as const,
        currency: 'PKR' as const,
        timezone: household.timezone,
      };
      await this.idempotency.complete(userId, route, idempotencyKey, 201, summary, tx);
      return summary;
    });

    return result;
  }

  async listForUser(userId: string) {
    const memberships = await this.households.listActiveMembershipsForUser(userId);
    return {
      data: memberships
        .filter((m) => !m.household.deletedAt || m.role === 'OWNER')
        .map((m) => ({
          id: m.household.id,
          name: m.household.name,
          role: m.role,
          currency: 'PKR' as const,
          timezone: m.household.timezone,
          deletedAt: m.household.deletedAt?.toISOString() ?? null,
        })),
    };
  }

  async get(ctx: HouseholdContext) {
    const household = await this.households.findById(ctx.householdId);
    if (!household || household.deletedAt) throw DomainError.notFound();
    const memberCount = await this.households.countActiveMembers(ctx.householdId);
    return {
      id: household.id,
      name: household.name,
      role: ctx.role,
      currency: 'PKR' as const,
      timezone: household.timezone,
      autoCopyBudget: household.autoCopyBudget,
      memberCount,
    };
  }

  async update(
    ctx: HouseholdContext,
    data: { name?: string; autoCopyBudget?: boolean },
  ) {
    if (ctx.role === 'MEMBER') throw DomainError.forbidden();
    const household = await this.households.update(ctx.householdId, data);
    await this.audit.record({
      householdId: ctx.householdId,
      actorUserId: ctx.userId,
      action: 'HOUSEHOLD_UPDATED',
      entityType: 'household',
      entityId: ctx.householdId,
      after: data,
    });
    return {
      id: household.id,
      name: household.name,
      role: ctx.role,
      currency: 'PKR' as const,
      timezone: household.timezone,
      autoCopyBudget: household.autoCopyBudget,
    };
  }

  /** HH-05: soft-delete with 30-day restore window. */
  async scheduleDeletion(
    ctx: HouseholdContext,
    body: { confirmName: string; password: string },
  ) {
    if (ctx.role !== 'OWNER') throw DomainError.forbidden();
    const household = await this.households.findById(ctx.householdId);
    if (!household || household.deletedAt) throw DomainError.notFound();
    if (household.name.trim() !== body.confirmName.trim()) {
      throw new DomainError(
        ErrorCodes.CONFIRMATION_MISMATCH,
        'Household name does not match',
        422,
      );
    }
    const user = await this.users.findById(ctx.userId);
    if (!user || !(await verifyPassword(user.passwordHash, body.password))) {
      throw new DomainError(ErrorCodes.REAUTH_REQUIRED, 'Password required', 403);
    }

    const deletedAt = new Date();
    const purgeAfter = new Date(deletedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
    await this.uow.run(async (tx) => {
      await this.households.update(
        ctx.householdId,
        { deletedAt, purgeAfter },
        tx,
      );
      await this.invitations.revokeAllPending(ctx.householdId, tx);
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'HOUSEHOLD_DELETION_SCHEDULED',
          entityType: 'household',
          entityId: ctx.householdId,
          after: { purgeAfter: purgeAfter.toISOString() },
        },
        tx,
      );
    });
    return { restorableUntil: purgeAfter.toISOString() };
  }

  /** HH-06: clear soft-delete before purge_after. */
  async restore(ctx: HouseholdContext) {
    if (ctx.role !== 'OWNER') throw DomainError.forbidden();
    const household = await this.households.findById(ctx.householdId);
    if (!household?.deletedAt) throw DomainError.notFound();
    if (household.purgeAfter && household.purgeAfter < new Date()) {
      throw DomainError.notFound();
    }
    const restored = await this.households.update(ctx.householdId, {
      deletedAt: null,
      purgeAfter: null,
    });
    await this.audit.record({
      householdId: ctx.householdId,
      actorUserId: ctx.userId,
      action: 'HOUSEHOLD_RESTORED',
      entityType: 'household',
      entityId: ctx.householdId,
    });
    return {
      id: restored.id,
      name: restored.name,
      role: 'OWNER' as const,
      currency: 'PKR' as const,
      timezone: restored.timezone,
      deletedAt: null,
    };
  }

  async listMembers(ctx: HouseholdContext, status: 'ACTIVE' | 'all' = 'ACTIVE') {
    const rows = await this.households.listMembers(ctx.householdId, status);
    return {
      data: rows.map((m) => ({
        id: m.id,
        userId: m.userId,
        role: m.role,
        status: m.status,
        displayName: m.displayName,
        fullName: m.user.fullName,
        email: m.user.email,
        joinedAt: m.joinedAt.toISOString(),
      })),
    };
  }

  async updateMember(
    ctx: HouseholdContext,
    memberId: string,
    data: { role?: 'ADMIN' | 'MEMBER'; displayName?: string },
  ) {
    const member = await this.households.findMember(ctx.householdId, memberId);
    if (!member || member.status !== 'ACTIVE') throw DomainError.notFound();

    if (data.role) {
      if (ctx.role !== 'OWNER') throw DomainError.forbidden();
      if (member.role === 'OWNER') {
        throw new DomainError(
          ErrorCodes.OWNER_ROLE_PROTECTED,
          'Cannot change owner role',
          409,
        );
      }
    }
    if (data.displayName !== undefined && member.userId !== ctx.userId && ctx.role === 'MEMBER') {
      throw DomainError.forbidden();
    }

    const updated = await this.households.updateMember(memberId, {
      role: data.role,
      displayName: data.displayName,
    });
    await this.audit.record({
      householdId: ctx.householdId,
      actorUserId: ctx.userId,
      action: 'MEMBER_UPDATED',
      entityType: 'household_member',
      entityId: memberId,
      after: data,
    });
    return {
      id: updated.id,
      userId: updated.userId,
      role: updated.role,
      status: updated.status,
      displayName: updated.displayName,
      joinedAt: updated.joinedAt.toISOString(),
    };
  }

  async removeMember(ctx: HouseholdContext, memberId: string) {
    const member = await this.households.findMember(ctx.householdId, memberId);
    if (!member || member.status !== 'ACTIVE') throw DomainError.notFound();
    if (!canRemoveMember(ctx.role, member.role)) {
      throw DomainError.forbidden();
    }
    const count = await this.households.countActiveMembers(ctx.householdId);
    if (count <= 1) {
      throw new DomainError(ErrorCodes.LAST_MEMBER, 'Cannot remove last member', 409);
    }

    await this.uow.run(async (tx) => {
      await this.households.updateMember(
        memberId,
        {
          status: 'REMOVED',
          removedAt: new Date(),
          removedByMemberId: ctx.memberId,
        },
        tx,
      );
      await this.invitations.revokePendingForMember(ctx.householdId, memberId, tx);
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'MEMBER_REMOVED',
          entityType: 'household_member',
          entityId: memberId,
        },
        tx,
      );
    });
  }

  async leave(ctx: HouseholdContext) {
    if (ctx.role === 'OWNER') {
      throw new DomainError(
        ErrorCodes.OWNER_CANNOT_LEAVE,
        'Owner must transfer ownership before leaving',
        409,
      );
    }
    await this.uow.run(async (tx) => {
      await this.households.updateMember(
        ctx.memberId,
        { status: 'LEFT', removedAt: new Date() },
        tx,
      );
      await this.invitations.revokePendingForMember(ctx.householdId, ctx.memberId, tx);
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'MEMBER_LEFT',
          entityType: 'household_member',
          entityId: ctx.memberId,
        },
        tx,
      );
    });
  }

  async transferOwnership(
    ctx: HouseholdContext,
    targetMemberId: string,
    password: string,
  ) {
    if (ctx.role !== 'OWNER') throw DomainError.forbidden();
    const user = await this.users.findById(ctx.userId);
    if (!user || !(await verifyPassword(user.passwordHash, password))) {
      throw new DomainError(ErrorCodes.REAUTH_REQUIRED, 'Password required', 403);
    }

    const target = await this.households.findMember(ctx.householdId, targetMemberId);
    if (!target || target.status !== 'ACTIVE' || target.role === 'OWNER') {
      throw new DomainError(ErrorCodes.INVALID_TARGET, 'Invalid transfer target', 422);
    }

    return this.uow.run(async (tx) => {
      // Lock order: demote owner first conceptually via sequential updates
      await this.households.updateMember(ctx.memberId, { role: 'ADMIN' }, tx);
      await this.households.updateMember(targetMemberId, { role: 'OWNER' }, tx);
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'OWNERSHIP_TRANSFERRED',
          entityType: 'household',
          entityId: ctx.householdId,
          after: { previousOwner: ctx.memberId, newOwner: targetMemberId },
        },
        tx,
      );
      return {
        previousOwner: { id: ctx.memberId, role: 'ADMIN' as const },
        newOwner: { id: targetMemberId, role: 'OWNER' as const },
      };
    });
  }

  async createInvitation(
    ctx: HouseholdContext,
    body: { role: 'ADMIN' | 'MEMBER'; email?: string; maxUses?: number },
    idempotencyKey?: string,
  ) {
    if (ctx.role === 'MEMBER') throw DomainError.forbidden();
    if (!canGrantRole(ctx.role, body.role)) {
      throw new DomainError(
        ErrorCodes.ROLE_GRANT_NOT_ALLOWED,
        'Cannot grant that role',
        403,
      );
    }
    if (body.maxUses && body.maxUses > 1 && ctx.role !== 'OWNER') {
      throw DomainError.forbidden();
    }

    const key = idempotencyKey ?? uuidv7();
    const route = 'POST /households/:id/invitations';
    const requestHash = this.idempotency.hashBody(body);
    const begin = await this.idempotency.begin(
      ctx.userId,
      route,
      key,
      requestHash,
      ctx.householdId,
    );
    if (begin !== 'proceed') return begin.responseBody;

    const count = await this.households.countActiveMembers(ctx.householdId);
    if (count >= MAX_MEMBERS) {
      throw new DomainError(
        ErrorCodes.MEMBER_LIMIT_REACHED,
        'Member limit reached',
        409,
      );
    }

    if (body.email) {
      const existingUser = await this.users.findByEmail(body.email);
      if (existingUser) {
        const existing = await this.households.findMembership(
          ctx.householdId,
          existingUser.id,
        );
        if (existing?.status === 'ACTIVE') {
          throw new DomainError(ErrorCodes.ALREADY_MEMBER, 'Already a member', 409);
        }
      }
    }

    const raw = randomToken(32);
    const id = uuidv7();
    const invite = await this.invitations.create({
      id,
      householdId: ctx.householdId,
      invitedByMemberId: ctx.memberId,
      role: body.role,
      email: body.email,
      tokenHash: sha256(raw),
      maxUses: body.maxUses ?? 1,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    const link = `${this.config.webOrigin}/invite/${raw}`;
    const response = {
      id: invite.id,
      role: invite.role as 'ADMIN' | 'MEMBER',
      email: invite.email,
      status: invite.status,
      maxUses: invite.maxUses,
      useCount: invite.useCount,
      expiresAt: invite.expiresAt.toISOString(),
      link,
    };

    if (body.email && this.config.features.email && this.mail.isConfigured()) {
      void this.mail.send({
        to: body.email,
        subject: 'You are invited to a GharManager household',
        text: `Join household: ${link}`,
      });
    }

    await this.idempotency.complete(ctx.userId, route, key, 201, response);
    await this.audit.record({
      householdId: ctx.householdId,
      actorUserId: ctx.userId,
      action: 'INVITATION_CREATED',
      entityType: 'invitation',
      entityId: id,
    });
    return response;
  }

  async listInvitations(ctx: HouseholdContext, status?: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED') {
    if (ctx.role === 'MEMBER') throw DomainError.forbidden();
    const rows = await this.invitations.list(ctx.householdId, status);
    return {
      data: rows.map((i) => ({
        id: i.id,
        role: i.role as 'ADMIN' | 'MEMBER',
        email: i.email,
        status: i.status,
        maxUses: i.maxUses,
        useCount: i.useCount,
        expiresAt: i.expiresAt.toISOString(),
      })),
    };
  }

  async revokeInvitation(ctx: HouseholdContext, invitationId: string) {
    if (ctx.role === 'MEMBER') throw DomainError.forbidden();
    const invite = await this.invitations.findById(ctx.householdId, invitationId);
    if (!invite) throw DomainError.notFound();
    if (!canRevokeInvite(ctx.role, ctx.memberId, invite)) {
      throw DomainError.forbidden();
    }
    await this.invitations.update(invitationId, { status: 'REVOKED' });
  }

  async previewInvitation(token: string) {
    const invite = await this.invitations.findByTokenHash(sha256(token));
    if (
      !invite ||
      invite.status !== 'PENDING' ||
      invite.expiresAt < new Date() ||
      invite.useCount >= invite.maxUses ||
      invite.household.deletedAt
    ) {
      throw new DomainError(ErrorCodes.INVITATION_INVALID, 'Invitation invalid', 410);
    }
    return {
      householdName: invite.household.name,
      inviterName:
        invite.invitedByMember.displayName ?? invite.invitedByMember.user.fullName,
      role: invite.role as Exclude<MemberRole, 'OWNER'>,
      expiresAt: invite.expiresAt.toISOString(),
    };
  }

  async acceptInvitation(userId: string, token: string) {
    const invite = await this.invitations.findByTokenHash(sha256(token));
    if (
      !invite ||
      invite.status !== 'PENDING' ||
      invite.expiresAt < new Date() ||
      invite.useCount >= invite.maxUses ||
      invite.household.deletedAt
    ) {
      throw new DomainError(ErrorCodes.INVITATION_INVALID, 'Invitation invalid', 410);
    }

    const user = await this.users.findById(userId);
    if (!user) throw DomainError.notFound();

    if (invite.email && invite.email.toLowerCase() !== user.email.toLowerCase()) {
      throw new DomainError(
        ErrorCodes.INVITATION_EMAIL_MISMATCH,
        'Invitation email mismatch',
        403,
      );
    }

    const memberships = await this.households.countMembershipsActive(userId);
    if (memberships >= MAX_MEMBERSHIPS) {
      throw new DomainError(
        ErrorCodes.MEMBER_LIMIT_REACHED,
        'Membership limit reached',
        409,
      );
    }

    // Cap role if inviter was demoted
    const inviter = await this.households.findMember(
      invite.householdId,
      invite.invitedByMemberId,
    );
    let role = invite.role as MemberRole;
    if (inviter?.status === 'ACTIVE' && !canGrantRole(inviter.role, role)) {
      role = 'MEMBER';
    }

    return this.uow.run(async (tx) => {
      const existing = await this.households.findMembership(
        invite.householdId,
        userId,
        tx,
      );
      if (existing?.status === 'ACTIVE') {
        throw new DomainError(ErrorCodes.ALREADY_MEMBER, 'Already a member', 409);
      }

      const activeCount = await this.households.countActiveMembers(invite.householdId, tx);
      if (activeCount >= MAX_MEMBERS) {
        throw new DomainError(
          ErrorCodes.MEMBER_LIMIT_REACHED,
          'Member limit reached',
          409,
        );
      }

      let memberId: string;
      if (existing) {
        await this.households.updateMember(
          existing.id,
          {
            status: 'ACTIVE',
            role,
            displayName: user.fullName,
            joinedAt: new Date(),
            removedAt: null,
            removedByMemberId: null,
          },
          tx,
        );
        memberId = existing.id;
      } else {
        memberId = uuidv7();
        await this.households.createMember(
          {
            id: memberId,
            householdId: invite.householdId,
            userId,
            role,
            displayName: user.fullName,
          },
          tx,
        );
      }

      const nextUse = invite.useCount + 1;
      await this.invitations.update(
        invite.id,
        {
          useCount: nextUse,
          status: nextUse >= invite.maxUses ? 'ACCEPTED' : 'PENDING',
          lastAcceptedByUserId: userId,
          lastAcceptedAt: new Date(),
        },
        tx,
      );

      await this.audit.record(
        {
          householdId: invite.householdId,
          actorUserId: userId,
          action: 'INVITATION_ACCEPTED',
          entityType: 'invitation',
          entityId: invite.id,
        },
        tx,
      );

      return {
        household: {
          id: invite.household.id,
          name: invite.household.name,
          role,
          currency: 'PKR' as const,
          timezone: invite.household.timezone,
        },
        role,
      };
    });
  }
}
