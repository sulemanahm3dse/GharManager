import { Injectable } from '@nestjs/common';
import { Prisma, type UtilityType } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';

export const accountInclude = {
  provider: { select: { id: true, name: true } },
  expenseCategory: { select: { id: true, name: true, archivedAt: true } },
} satisfies Prisma.UtilityAccountInclude;

export type AccountWithRelations = Prisma.UtilityAccountGetPayload<{ include: typeof accountInclude }>;

export type AccountWriteData = {
  utilityType: UtilityType;
  providerId: string | null;
  customProviderName: string | null;
  nickname: string;
  accountNumber: string | null;
  meterNumber: string | null;
  unit: string | null;
  expenseCategoryId: string;
  notes: string | null;
};

@Injectable()
export class UtilityAccountsRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(
    householdId: string,
    filters: { utilityType?: UtilityType; includeArchived: boolean },
    db: DbClient = this.prisma,
  ): Promise<AccountWithRelations[]> {
    return db.utilityAccount.findMany({
      where: {
        householdId,
        ...(filters.utilityType ? { utilityType: filters.utilityType } : {}),
        ...(filters.includeArchived ? {} : { archivedAt: null }),
      },
      include: accountInclude,
      orderBy: [{ utilityType: 'asc' }, { nickname: 'asc' }, { id: 'asc' }],
    });
  }

  findById(
    householdId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<AccountWithRelations | null> {
    return db.utilityAccount.findFirst({ where: { id, householdId }, include: accountInclude });
  }

  /** Serializes readings and bill flag recomputation per account; must run inside a transaction. */
  async lockForUpdate(householdId: string, id: string, tx: Prisma.TransactionClient): Promise<boolean> {
    const rows = await tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`
        SELECT id FROM "utility_accounts"
        WHERE id = ${id}::uuid AND household_id = ${householdId}::uuid
        FOR UPDATE
      `,
    );
    return rows.length > 0;
  }

  countActive(householdId: string, db: DbClient = this.prisma) {
    return db.utilityAccount.count({ where: { householdId, archivedAt: null } });
  }

  /** Mirrors the partial unique index `utility_accounts_provider_number`. */
  findActiveByProviderNumber(
    householdId: string,
    providerId: string,
    accountNumber: string,
    excludeId?: string,
    db: DbClient = this.prisma,
  ) {
    return db.utilityAccount.findFirst({
      where: {
        householdId,
        providerId,
        accountNumber,
        archivedAt: null,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
  }

  findDefaultCategory(householdId: string, systemKey: string, db: DbClient = this.prisma) {
    return db.expenseCategory.findFirst({ where: { householdId, systemKey } });
  }

  create(
    data: AccountWriteData & { id: string; householdId: string },
    db: DbClient = this.prisma,
  ): Promise<AccountWithRelations> {
    return db.utilityAccount.create({
      data: { ...data, isActive: true },
      include: accountInclude,
    });
  }

  update(
    id: string,
    data: Partial<AccountWriteData & { isActive: boolean; archivedAt: Date | null }>,
    db: DbClient = this.prisma,
  ): Promise<AccountWithRelations> {
    return db.utilityAccount.update({ where: { id }, data, include: accountInclude });
  }

  countBills(householdId: string, accountId: string, db: DbClient = this.prisma) {
    return db.utilityBill.count({ where: { householdId, utilityAccountId: accountId } });
  }

  countOpenBills(householdId: string, accountId: string, db: DbClient = this.prisma) {
    return db.utilityBill.count({
      where: {
        householdId,
        utilityAccountId: accountId,
        status: { in: ['OPEN', 'PARTIALLY_PAID'] },
      },
    });
  }
}
