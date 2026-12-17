import { Injectable } from '@nestjs/common';
import { Prisma, type ExpenseSource, type RecordStatus } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';
import { type ExpenseCursor, type ExpenseSort } from '../domain/expense-cursor';
import { toDbDate } from '../domain/expense-date';

export type ExpenseFilters = {
  from?: string;
  to?: string;
  categoryId?: string[];
  paymentMethodId?: string[];
  paidByMemberId?: string;
  createdByMemberId?: string;
  sourceType?: ExpenseSource;
  /** When set, overrides `sourceType` (OR across types). */
  sourceTypes?: ExpenseSource[];
  minAmount?: string;
  maxAmount?: string;
  q?: string;
  status: 'ACTIVE' | 'VOID' | 'ALL';
};

export type SummaryField = 'categoryId' | 'paidByMemberId' | 'paymentMethodId' | 'expenseDate';

export type SummaryRow = {
  key: string | Date | null;
  amount: Prisma.Decimal | null;
  count: number;
};

const memberSelect = {
  select: { id: true, displayName: true, user: { select: { fullName: true } } },
} as const;

export const expenseInclude = {
  category: { select: { id: true, name: true, archivedAt: true } },
  paymentMethod: { select: { id: true, name: true, archivedAt: true } },
  paidBy: memberSelect,
  createdBy: memberSelect,
} satisfies Prisma.ExpenseInclude;

export type ExpenseWithRelations = Prisma.ExpenseGetPayload<{ include: typeof expenseInclude }>;

const detailInclude = {
  ...expenseInclude,
  recurringOccurrence: { select: { id: true, recurringExpenseId: true, scheduledDate: true } },
  shoppingList: { select: { id: true } },
  maintenanceCompletion: { select: { id: true, maintenanceTaskId: true } },
} satisfies Prisma.ExpenseInclude;

export type ExpenseDetail = Prisma.ExpenseGetPayload<{ include: typeof detailInclude }>;

function buildWhere(householdId: string, f: ExpenseFilters): Prisma.ExpenseWhereInput {
  const where: Prisma.ExpenseWhereInput = { householdId };
  if (f.status !== 'ALL') where.status = f.status satisfies RecordStatus;
  if (f.from || f.to) {
    where.expenseDate = {
      ...(f.from ? { gte: toDbDate(f.from) } : {}),
      ...(f.to ? { lte: toDbDate(f.to) } : {}),
    };
  }
  if (f.categoryId?.length) where.categoryId = { in: f.categoryId };
  if (f.paymentMethodId?.length) where.paymentMethodId = { in: f.paymentMethodId };
  if (f.paidByMemberId) where.paidByMemberId = f.paidByMemberId;
  if (f.createdByMemberId) where.createdByMemberId = f.createdByMemberId;
  if (f.sourceTypes?.length) where.sourceType = { in: f.sourceTypes };
  else if (f.sourceType) where.sourceType = f.sourceType;
  if (f.minAmount || f.maxAmount) {
    where.amount = {
      ...(f.minAmount ? { gte: f.minAmount } : {}),
      ...(f.maxAmount ? { lte: f.maxAmount } : {}),
    };
  }
  if (f.q) where.description = { contains: f.q, mode: 'insensitive' };
  return where;
}

function orderFor(sort: ExpenseSort): Prisma.ExpenseOrderByWithRelationInput[] {
  switch (sort) {
    case 'date_asc':
      return [{ expenseDate: 'asc' }, { id: 'asc' }];
    case 'amount_desc':
      return [{ amount: 'desc' }, { id: 'desc' }];
    case 'date_desc':
      return [{ expenseDate: 'desc' }, { id: 'desc' }];
  }
}

function afterCursor(cursor: ExpenseCursor): Prisma.ExpenseWhereInput {
  const date = toDbDate(cursor.expenseDate);
  switch (cursor.sort) {
    case 'date_asc':
      return {
        OR: [{ expenseDate: { gt: date } }, { expenseDate: date, id: { gt: cursor.id } }],
      };
    case 'amount_desc':
      return {
        OR: [{ amount: { lt: cursor.amount } }, { amount: cursor.amount, id: { lt: cursor.id } }],
      };
    case 'date_desc':
      return {
        OR: [{ expenseDate: { lt: date } }, { expenseDate: date, id: { lt: cursor.id } }],
      };
  }
}

@Injectable()
export class ExpensesRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(
    data: {
      id: string;
      householdId: string;
      categoryId: string;
      paymentMethodId: string | null;
      paidByMemberId: string | null;
      createdByMemberId: string;
      amount: string;
      expenseDate: string;
      description: string | null;
      notes: string | null;
      sourceType?: ExpenseSource;
    },
    db: DbClient = this.prisma,
  ): Promise<ExpenseWithRelations> {
    return db.expense.create({
      data: {
        id: data.id,
        householdId: data.householdId,
        categoryId: data.categoryId,
        paymentMethodId: data.paymentMethodId,
        paidByMemberId: data.paidByMemberId,
        createdByMemberId: data.createdByMemberId,
        amount: data.amount,
        expenseDate: toDbDate(data.expenseDate),
        description: data.description,
        notes: data.notes,
        sourceType: data.sourceType ?? 'MANUAL',
        status: 'ACTIVE',
      },
      include: expenseInclude,
    });
  }

  findById(
    householdId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<ExpenseWithRelations | null> {
    return db.expense.findFirst({ where: { id, householdId }, include: expenseInclude });
  }

  findDetail(
    householdId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<ExpenseDetail | null> {
    return db.expense.findFirst({ where: { id, householdId }, include: detailInclude });
  }

  /** Row lock for the edit and void flows; must run inside a transaction. */
  async lockForUpdate(
    householdId: string,
    id: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const rows = await tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`
        SELECT id FROM "expenses"
        WHERE id = ${id}::uuid AND household_id = ${householdId}::uuid
        FOR UPDATE
      `,
    );
    return rows.length > 0;
  }

  update(
    id: string,
    data: Partial<{
      amount: string;
      categoryId: string;
      expenseDate: string;
      paymentMethodId: string | null;
      paidByMemberId: string | null;
      description: string | null;
      notes: string | null;
    }>,
    db: DbClient = this.prisma,
  ): Promise<ExpenseWithRelations> {
    const { expenseDate, ...rest } = data;
    return db.expense.update({
      where: { id },
      data: {
        ...rest,
        ...(expenseDate !== undefined ? { expenseDate: toDbDate(expenseDate) } : {}),
      },
      include: expenseInclude,
    });
  }

  markVoid(
    id: string,
    data: { voidedAt: Date; voidedByMemberId: string; voidReason: string },
    db: DbClient = this.prisma,
  ): Promise<ExpenseWithRelations> {
    return db.expense.update({
      where: { id },
      data: { status: 'VOID', ...data },
      include: expenseInclude,
    });
  }

  findDuplicateCandidates(
    householdId: string,
    input: { amount: string; categoryId: string; from: string; to: string },
    take: number,
    db: DbClient = this.prisma,
  ): Promise<ExpenseWithRelations[]> {
    return db.expense.findMany({
      where: {
        householdId,
        status: 'ACTIVE',
        categoryId: input.categoryId,
        amount: input.amount,
        expenseDate: { gte: toDbDate(input.from), lte: toDbDate(input.to) },
      },
      include: expenseInclude,
      orderBy: [{ expenseDate: 'desc' }, { id: 'desc' }],
      take,
    });
  }

  list(
    householdId: string,
    filters: ExpenseFilters,
    sort: ExpenseSort,
    cursor: ExpenseCursor | null,
    take: number,
    db: DbClient = this.prisma,
  ): Promise<ExpenseWithRelations[]> {
    const where = buildWhere(householdId, filters);
    return db.expense.findMany({
      where: cursor ? { AND: [where, afterCursor(cursor)] } : where,
      include: expenseInclude,
      orderBy: orderFor(sort),
      take,
    });
  }

  async totals(householdId: string, filters: ExpenseFilters, db: DbClient = this.prisma) {
    const agg = await db.expense.aggregate({
      where: buildWhere(householdId, filters),
      _sum: { amount: true },
      _count: { _all: true },
    });
    return { count: agg._count._all, sum: agg._sum.amount };
  }

  /** Daily category totals for rolling up into month × category matrices. */
  async sumByDateAndCategory(
    householdId: string,
    filters: ExpenseFilters,
    db: DbClient = this.prisma,
  ): Promise<Array<{ expenseDate: Date; categoryId: string; amount: Prisma.Decimal | null; count: number }>> {
    const where = buildWhere(householdId, filters);
    const rows = await db.expense.groupBy({
      by: ['expenseDate', 'categoryId'],
      where,
      _sum: { amount: true },
      _count: { _all: true },
    });
    return rows.map((r) => ({
      expenseDate: r.expenseDate,
      categoryId: r.categoryId,
      amount: r._sum.amount,
      count: r._count._all,
    }));
  }

  async sumBy(
    householdId: string,
    filters: ExpenseFilters,
    field: SummaryField,
    db: DbClient = this.prisma,
  ): Promise<SummaryRow[]> {
    const where = buildWhere(householdId, filters);
    const aggregates = { _sum: { amount: true }, _count: { _all: true } } as const;
    switch (field) {
      case 'categoryId': {
        const rows = await db.expense.groupBy({ by: ['categoryId'], where, ...aggregates });
        return rows.map((r) => ({
          key: r.categoryId,
          amount: r._sum.amount,
          count: r._count._all,
        }));
      }
      case 'paidByMemberId': {
        const rows = await db.expense.groupBy({ by: ['paidByMemberId'], where, ...aggregates });
        return rows.map((r) => ({
          key: r.paidByMemberId,
          amount: r._sum.amount,
          count: r._count._all,
        }));
      }
      case 'paymentMethodId': {
        const rows = await db.expense.groupBy({ by: ['paymentMethodId'], where, ...aggregates });
        return rows.map((r) => ({
          key: r.paymentMethodId,
          amount: r._sum.amount,
          count: r._count._all,
        }));
      }
      case 'expenseDate': {
        const rows = await db.expense.groupBy({ by: ['expenseDate'], where, ...aggregates });
        return rows.map((r) => ({
          key: r.expenseDate,
          amount: r._sum.amount,
          count: r._count._all,
        }));
      }
    }
  }

  listForExport(
    householdId: string,
    filters: ExpenseFilters,
    take: number,
    db: DbClient = this.prisma,
  ): Promise<ExpenseWithRelations[]> {
    return db.expense.findMany({
      where: buildWhere(householdId, filters),
      include: expenseInclude,
      orderBy: orderFor('date_desc'),
      take,
    });
  }

  async countAttachments(
    householdId: string,
    expenseIds: string[],
    db: DbClient = this.prisma,
  ): Promise<Map<string, number>> {
    if (expenseIds.length === 0) return new Map();
    const rows = await db.attachment.groupBy({
      by: ['entityId'],
      where: {
        householdId,
        entityType: 'EXPENSE',
        entityId: { in: expenseIds },
        deletedAt: null,
      },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.entityId, r._count._all]));
  }

  listAttachments(householdId: string, expenseId: string, db: DbClient = this.prisma) {
    return db.attachment.findMany({
      where: { householdId, entityType: 'EXPENSE', entityId: expenseId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
    });
  }

  listHistory(householdId: string, expenseId: string, db: DbClient = this.prisma) {
    return db.auditLog.findMany({
      where: { householdId, entityType: 'expense', entityId: expenseId },
      include: { actor: { select: { id: true, fullName: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }
}
