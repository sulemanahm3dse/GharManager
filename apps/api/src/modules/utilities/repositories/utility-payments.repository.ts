import { Injectable } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';
import { toDbDate } from '../../expenses/domain/expense-date';
import { type DateCursor } from '../domain/date-cursor';

const memberSelect = {
  select: { id: true, displayName: true, user: { select: { fullName: true } } },
} as const;

export const paymentInclude = {
  paymentMethod: { select: { id: true, name: true, archivedAt: true } },
  paidBy: memberSelect,
  bill: {
    select: {
      id: true,
      utilityAccountId: true,
      billingPeriodStart: true,
      billingPeriodEnd: true,
      account: { select: { id: true, nickname: true, utilityType: true } },
    },
  },
} satisfies Prisma.UtilityPaymentInclude;

export type PaymentWithRelations = Prisma.UtilityPaymentGetPayload<{ include: typeof paymentInclude }>;

export type PaymentFilters = {
  billId?: string;
  accountId?: string;
  from?: string;
  to?: string;
  status: 'ACTIVE' | 'VOID' | 'ALL';
};

function buildWhere(householdId: string, f: PaymentFilters): Prisma.UtilityPaymentWhereInput {
  const where: Prisma.UtilityPaymentWhereInput = { householdId };
  if (f.status !== 'ALL') where.status = f.status;
  if (f.billId) where.utilityBillId = f.billId;
  if (f.accountId) where.bill = { utilityAccountId: f.accountId };
  if (f.from || f.to) {
    where.paymentDate = {
      ...(f.from ? { gte: toDbDate(f.from) } : {}),
      ...(f.to ? { lte: toDbDate(f.to) } : {}),
    };
  }
  return where;
}

@Injectable()
export class UtilityPaymentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(
    householdId: string,
    filters: PaymentFilters,
    cursor: DateCursor | null,
    take: number,
    db: DbClient = this.prisma,
  ): Promise<PaymentWithRelations[]> {
    const where = buildWhere(householdId, filters);
    const after: Prisma.UtilityPaymentWhereInput | null = cursor
      ? {
          OR: [
            { paymentDate: { lt: toDbDate(cursor.date) } },
            { paymentDate: toDbDate(cursor.date), id: { lt: cursor.id } },
          ],
        }
      : null;
    return db.utilityPayment.findMany({
      where: after ? { AND: [where, after] } : where,
      include: paymentInclude,
      orderBy: [{ paymentDate: 'desc' }, { id: 'desc' }],
      take,
    });
  }

  listForBill(
    householdId: string,
    billId: string,
    activeOnly: boolean,
    db: DbClient = this.prisma,
  ): Promise<PaymentWithRelations[]> {
    return db.utilityPayment.findMany({
      where: { householdId, utilityBillId: billId, ...(activeOnly ? { status: 'ACTIVE' } : {}) },
      include: paymentInclude,
      orderBy: [{ paymentDate: 'asc' }, { id: 'asc' }],
    });
  }

  findById(
    householdId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<PaymentWithRelations | null> {
    return db.utilityPayment.findFirst({ where: { id, householdId }, include: paymentInclude });
  }

  create(
    data: {
      id: string;
      householdId: string;
      utilityBillId: string;
      expenseId: string;
      amount: string;
      paymentDate: string;
      paymentMethodId: string | null;
      paidByMemberId: string | null;
      reference: string | null;
      createdByMemberId: string;
    },
    db: DbClient = this.prisma,
  ): Promise<PaymentWithRelations> {
    return db.utilityPayment.create({
      data: { ...data, paymentDate: toDbDate(data.paymentDate), status: 'ACTIVE' },
      include: paymentInclude,
    });
  }

  markVoid(
    id: string,
    data: { voidedAt: Date; voidedByMemberId: string; voidReason: string },
    db: DbClient = this.prisma,
  ): Promise<PaymentWithRelations> {
    return db.utilityPayment.update({
      where: { id },
      data: { status: 'VOID', ...data },
      include: paymentInclude,
    });
  }
}
