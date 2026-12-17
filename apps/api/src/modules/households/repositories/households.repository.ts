import { Injectable } from '@nestjs/common';
import { type Household, type MemberRole, type MemberStatus } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';

@Injectable()
export class HouseholdsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(
    data: {
      id: string;
      name: string;
      createdByUserId: string;
    },
    db: DbClient = this.prisma,
  ): Promise<Household> {
    return db.household.create({
      data: {
        id: data.id,
        name: data.name,
        createdByUserId: data.createdByUserId,
      },
    });
  }

  findById(id: string, db: DbClient = this.prisma) {
    return db.household.findUnique({ where: { id } });
  }

  update(
    id: string,
    data: {
      name?: string;
      autoCopyBudget?: boolean;
      deletedAt?: Date | null;
      purgeAfter?: Date | null;
    },
    db: DbClient = this.prisma,
  ) {
    return db.household.update({ where: { id }, data });
  }

  async listOwnedWithMemberCounts(userId: string, db: DbClient = this.prisma) {
    const rows = await db.householdMember.findMany({
      where: {
        userId,
        role: 'OWNER',
        status: 'ACTIVE',
        household: { deletedAt: null },
      },
      include: { household: true },
    });
    const result: { householdId: string; name: string; otherActiveMembers: number }[] = [];
    for (const row of rows) {
      const otherActiveMembers = await db.householdMember.count({
        where: {
          householdId: row.householdId,
          status: 'ACTIVE',
          userId: { not: userId },
        },
      });
      result.push({
        householdId: row.householdId,
        name: row.household.name,
        otherActiveMembers,
      });
    }
    return result;
  }

  countOwnedActive(userId: string, db: DbClient = this.prisma) {
    return db.householdMember.count({
      where: { userId, role: 'OWNER', status: 'ACTIVE', household: { deletedAt: null } },
    });
  }

  countMembershipsActive(userId: string, db: DbClient = this.prisma) {
    return db.householdMember.count({
      where: { userId, status: 'ACTIVE', household: { deletedAt: null } },
    });
  }

  createMember(
    data: {
      id: string;
      householdId: string;
      userId: string;
      role: MemberRole;
      displayName?: string | null;
      status?: MemberStatus;
    },
    db: DbClient = this.prisma,
  ) {
    return db.householdMember.create({
      data: {
        id: data.id,
        householdId: data.householdId,
        userId: data.userId,
        role: data.role,
        displayName: data.displayName,
        status: data.status ?? 'ACTIVE',
      },
    });
  }

  findMember(householdId: string, memberId: string, db: DbClient = this.prisma) {
    return db.householdMember.findFirst({
      where: { id: memberId, householdId },
      include: { user: true },
    });
  }

  findMembership(householdId: string, userId: string, db: DbClient = this.prisma) {
    return db.householdMember.findUnique({
      where: { householdId_userId: { householdId, userId } },
    });
  }

  listMembers(
    householdId: string,
    status: MemberStatus | 'all',
    db: DbClient = this.prisma,
  ) {
    return db.householdMember.findMany({
      where: {
        householdId,
        ...(status === 'all' ? {} : { status }),
      },
      include: { user: true },
      orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
    });
  }

  countActiveMembers(householdId: string, db: DbClient = this.prisma) {
    return db.householdMember.count({
      where: { householdId, status: 'ACTIVE' },
    });
  }

  listActiveMembershipsForUser(userId: string, db: DbClient = this.prisma) {
    return db.householdMember.findMany({
      where: { userId, status: 'ACTIVE' },
      include: { household: true },
      orderBy: { joinedAt: 'asc' },
    });
  }

  async listSummariesForUser(userId: string, db: DbClient = this.prisma) {
    const memberships = await this.listActiveMembershipsForUser(userId, db);
    return memberships
      .filter((m) => !m.household.deletedAt || m.role === 'OWNER')
      .map((m) => ({
        id: m.household.id,
        name: m.household.name,
        role: m.role,
        currency: 'PKR' as const,
        timezone: m.household.timezone,
        deletedAt: m.household.deletedAt?.toISOString() ?? null,
      }));
  }

  updateMember(
    id: string,
    data: Partial<{
      role: MemberRole;
      status: MemberStatus;
      displayName: string | null;
      removedAt: Date | null;
      removedByMemberId: string | null;
      joinedAt: Date;
    }>,
    db: DbClient = this.prisma,
  ) {
    return db.householdMember.update({ where: { id }, data });
  }
}
