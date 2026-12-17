import { Injectable } from '@nestjs/common';
import { type BillStatus, Prisma } from '@prisma/client';
import { type BillLineItem } from '@gharmanager/shared';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';
import { toDbDate } from '../../expenses/domain/expense-date';
import { type DateCursor } from '../domain/date-cursor';

export const billInclude = {
  account: {
    select: {
      id: true,
      nickname: true,
      utilityType: true,
      unit: true,
      customProviderName: true,
      expenseCategoryId: true,
      provider: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.UtilityBillInclude;

export type BillWithAccount = Prisma.UtilityBillGetPayload<{ include: typeof billInclude }>;

export type BillFilters = {
  accountId?: string;
  status?: BillStatus;
  overdue?: boolean;
  unusuallyHigh?: boolean;
  from?: string;
  to?: string;
};

export type BillTermsData = {
  billingPeriodStart: string;
  billingPeriodEnd: string;
  issueDate: string | null;
  dueDate: string;
  amountDue: string;
  amountDueLate: string | null;
  unitsConsumed: string | null;
  billReference: string | null;
  lineItems: BillLineItem[];
};

export type BillUpdateData = Partial<BillTermsData & { paidAmount: string; status: BillStatus }>;

export type FlagInput = {
  id: string;
  billingPeriodEnd: Date;
  amountDue: Prisma.Decimal;
  unitsConsumed: Prisma.Decimal | null;
  isUnusuallyHigh: boolean;
};

const OPEN_STATUSES: BillStatus[] = ['OPEN', 'PARTIALLY_PAID'];

function buildWhere(householdId: string, f: BillFilters, today: string): Prisma.UtilityBillWhereInput {
  const and: Prisma.UtilityBillWhereInput[] = [
    { householdId },
    f.status ? { status: f.status } : { status: { not: 'VOID' } },
  ];
  if (f.accountId) and.push({ utilityAccountId: f.accountId });
  if (f.unusuallyHigh !== undefined) and.push({ isUnusuallyHigh: f.unusuallyHigh });
  if (f.from) and.push({ dueDate: { gte: toDbDate(f.from) } });
  if (f.to) and.push({ dueDate: { lte: toDbDate(f.to) } });
  if (f.overdue !== undefined) {
    const overdue: Prisma.UtilityBillWhereInput = {
      status: { in: OPEN_STATUSES },
      dueDate: { lt: toDbDate(today) },
    };
    and.push(f.overdue ? overdue : { NOT: overdue });
  }
  return { AND: and };
}

function dateFields<T extends Partial<BillTermsData>>(data: T) {
  const { billingPeriodStart, billingPeriodEnd, issueDate, dueDate, ...rest } = data;
  return {
    ...rest,
    ...(billingPeriodStart !== undefined ? { billingPeriodStart: toDbDate(billingPeriodStart) } : {}),
    ...(billingPeriodEnd !== undefined ? { billingPeriodEnd: toDbDate(billingPeriodEnd) } : {}),
    ...(issueDate !== undefined ? { issueDate: issueDate === null ? null : toDbDate(issueDate) } : {}),
    ...(dueDate !== undefined ? { dueDate: toDbDate(dueDate) } : {}),
  };
}

@Injectable()
export class UtilityBillsRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(
    householdId: string,
    filters: BillFilters,
    today: string,
    cursor: DateCursor | null,
    take: number,
    db: DbClient = this.prisma,
  ): Promise<BillWithAccount[]> {
    const where = buildWhere(householdId, filters, today);
    const after: Prisma.UtilityBillWhereInput | null = cursor
      ? {
          OR: [
            { dueDate: { lt: toDbDate(cursor.date) } },
            { dueDate: toDbDate(cursor.date), id: { lt: cursor.id } },
          ],
        }
      : null;
    return db.utilityBill.findMany({
      where: after ? { AND: [where, after] } : where,
      include: billInclude,
      orderBy: [{ dueDate: 'desc' }, { id: 'desc' }],
      take,
    });
  }

  findById(householdId: string, id: string, db: DbClient = this.prisma): Promise<BillWithAccount | null> {
    return db.utilityBill.findFirst({ where: { id, householdId }, include: billInclude });
  }

  /** Open / partially paid bills for reminder sync. */
  listOpenBills(householdId: string, db: DbClient = this.prisma): Promise<BillWithAccount[]> {
    return db.utilityBill.findMany({
      where: { householdId, status: { in: OPEN_STATUSES } },
      include: billInclude,
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
      take: 200,
    });
  }

  listHouseholdIdsWithOpenBills(db: DbClient = this.prisma): Promise<{ householdId: string }[]> {
    return db.utilityBill.findMany({
      where: { status: { in: OPEN_STATUSES }, household: { deletedAt: null } },
      select: { householdId: true },
      distinct: ['householdId'],
      take: 500,
    });
  }

  /** Serializes payments, voids and edits on one bill (BR-PAY-13); must run inside a transaction. */
  async lockForUpdate(householdId: string, id: string, tx: Prisma.TransactionClient): Promise<boolean> {
    const rows = await tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`
        SELECT id FROM "utility_bills"
        WHERE id = ${id}::uuid AND household_id = ${householdId}::uuid
        FOR UPDATE
      `,
    );
    return rows.length > 0;
  }

  /** BR-UTL-4 hard duplicate; mirrors the partial unique index `utility_bills_period_unique`. */
  findSamePeriod(
    householdId: string,
    accountId: string,
    start: string,
    end: string,
    excludeId?: string,
    db: DbClient = this.prisma,
  ) {
    return db.utilityBill.findFirst({
      where: {
        householdId,
        utilityAccountId: accountId,
        billingPeriodStart: toDbDate(start),
        billingPeriodEnd: toDbDate(end),
        status: { not: 'VOID' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
  }

  /** BR-UTL-4 soft duplicate: same reference, or same amount with a nearby due date. */
  findSoftDuplicates(
    householdId: string,
    accountId: string,
    input: { billReference: string | null; amountDue: string; dueFrom: string; dueTo: string },
    excludeId: string | undefined,
    take: number,
    db: DbClient = this.prisma,
  ): Promise<BillWithAccount[]> {
    const or: Prisma.UtilityBillWhereInput[] = [
      {
        amountDue: input.amountDue,
        dueDate: { gte: toDbDate(input.dueFrom), lte: toDbDate(input.dueTo) },
      },
    ];
    if (input.billReference) {
      or.push({ billReference: { equals: input.billReference, mode: 'insensitive' } });
    }
    return db.utilityBill.findMany({
      where: {
        householdId,
        utilityAccountId: accountId,
        status: { not: 'VOID' },
        OR: or,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      include: billInclude,
      orderBy: [{ dueDate: 'desc' }, { id: 'desc' }],
      take,
    });
  }

  create(
    data: BillTermsData & {
      id: string;
      householdId: string;
      utilityAccountId: string;
      paidAmount: string;
      status: BillStatus;
      isUnusuallyHigh: boolean;
      enteredByMemberId: string;
    },
    db: DbClient = this.prisma,
  ): Promise<BillWithAccount> {
    return db.utilityBill.create({
      data: {
        ...data,
        billingPeriodStart: toDbDate(data.billingPeriodStart),
        billingPeriodEnd: toDbDate(data.billingPeriodEnd),
        issueDate: data.issueDate === null ? null : toDbDate(data.issueDate),
        dueDate: toDbDate(data.dueDate),
      },
      include: billInclude,
    });
  }

  update(id: string, data: BillUpdateData, db: DbClient = this.prisma): Promise<BillWithAccount> {
    return db.utilityBill.update({ where: { id }, data: dateFields(data), include: billInclude });
  }

  markVoid(
    id: string,
    data: { voidedAt: Date; voidedByMemberId: string; voidReason: string },
    db: DbClient = this.prisma,
  ): Promise<BillWithAccount> {
    return db.utilityBill.update({
      where: { id },
      data: { status: 'VOID', ...data },
      include: billInclude,
    });
  }

  /** Non-void bills with due date in [from, to] (inclusive). */
  listDueBetween(
    householdId: string,
    from: string,
    to: string,
    db: DbClient = this.prisma,
  ): Promise<BillWithAccount[]> {
    return db.utilityBill.findMany({
      where: {
        householdId,
        status: { not: 'VOID' },
        dueDate: { gte: toDbDate(from), lte: toDbDate(to) },
      },
      include: billInclude,
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
    });
  }

  /** Most recent non-void bills for an account (newest due date first). */
  listRecentForAccount(
    householdId: string,
    accountId: string,
    take: number,
    db: DbClient = this.prisma,
  ) {
    return db.utilityBill.findMany({
      where: { householdId, utilityAccountId: accountId, status: { not: 'VOID' } },
      select: { id: true, amountDue: true, dueDate: true },
      orderBy: [{ dueDate: 'desc' }, { id: 'desc' }],
      take,
    });
  }

  listFlagInputs(householdId: string, accountId: string, db: DbClient = this.prisma): Promise<FlagInput[]> {
    return db.utilityBill.findMany({
      where: { householdId, utilityAccountId: accountId, status: { not: 'VOID' } },
      select: {
        id: true,
        billingPeriodEnd: true,
        amountDue: true,
        unitsConsumed: true,
        isUnusuallyHigh: true,
      },
      orderBy: [{ billingPeriodEnd: 'asc' }, { id: 'asc' }],
    });
  }

  /** Raw update so a neighbour's flag change does not bump its `updatedAt` and cause STALE_WRITE. */
  async setFlag(id: string, isUnusuallyHigh: boolean, db: DbClient = this.prisma): Promise<void> {
    await db.$executeRaw(
      Prisma.sql`UPDATE "utility_bills" SET is_unusually_high = ${isUnusuallyHigh} WHERE id = ${id}::uuid`,
    );
  }

  listForAnalysis(
    householdId: string,
    accountId: string,
    fromPeriodEnd: string,
    db: DbClient = this.prisma,
  ) {
    return db.utilityBill.findMany({
      where: {
        householdId,
        utilityAccountId: accountId,
        status: { not: 'VOID' },
        billingPeriodEnd: { gte: toDbDate(fromPeriodEnd) },
      },
      orderBy: [{ billingPeriodEnd: 'asc' }, { id: 'asc' }],
    });
  }

  listHistory(
    householdId: string,
    billId: string,
    paymentIds: string[],
    db: DbClient = this.prisma,
  ) {
    return db.auditLog.findMany({
      where: {
        householdId,
        OR: [
          { entityType: 'utility_bill', entityId: billId },
          ...(paymentIds.length ? [{ entityType: 'utility_payment', entityId: { in: paymentIds } }] : []),
        ],
      },
      include: { actor: { select: { id: true, fullName: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }
}
