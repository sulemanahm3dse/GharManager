import { Injectable } from '@nestjs/common';
import { type InvitationStatus, type MemberRole } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';

@Injectable()
export class InvitationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(
    data: {
      id: string;
      householdId: string;
      invitedByMemberId: string;
      role: MemberRole;
      email?: string;
      tokenHash: string;
      maxUses: number;
      expiresAt: Date;
    },
    db: DbClient = this.prisma,
  ) {
    return db.invitation.create({ data });
  }

  findById(householdId: string, id: string, db: DbClient = this.prisma) {
    return db.invitation.findFirst({ where: { id, householdId } });
  }

  findByTokenHash(tokenHash: string, db: DbClient = this.prisma) {
    return db.invitation.findUnique({
      where: { tokenHash },
      include: {
        household: true,
        invitedByMember: { include: { user: true } },
      },
    });
  }

  list(
    householdId: string,
    status?: InvitationStatus,
    db: DbClient = this.prisma,
  ) {
    return db.invitation.findMany({
      where: { householdId, ...(status ? { status } : { status: 'PENDING' }) },
      orderBy: { createdAt: 'desc' },
    });
  }

  update(
    id: string,
    data: Partial<{
      status: InvitationStatus;
      useCount: number;
      lastAcceptedByUserId: string;
      lastAcceptedAt: Date;
    }>,
    db: DbClient = this.prisma,
  ) {
    return db.invitation.update({ where: { id }, data });
  }

  revokePendingForMember(householdId: string, memberId: string, db: DbClient = this.prisma) {
    return db.invitation.updateMany({
      where: {
        householdId,
        invitedByMemberId: memberId,
        status: 'PENDING',
      },
      data: { status: 'REVOKED' },
    });
  }

  revokeAllPending(householdId: string, db: DbClient = this.prisma) {
    return db.invitation.updateMany({
      where: { householdId, status: 'PENDING' },
      data: { status: 'REVOKED' },
    });
  }
}
