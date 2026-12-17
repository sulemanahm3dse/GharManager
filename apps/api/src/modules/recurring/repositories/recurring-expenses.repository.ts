import { Injectable } from '@nestjs/common';
import { Prisma, type RecurrenceFrequency, type RecurringExpenseStatus } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';
import { toDbDate } from '../../expenses/domain/expense-date';

const memberSelect = {
  select: { id: true, displayName: true, user: { select: { fullName: true } } },
} as const;

export const ruleInclude = {
  category: { select: { id: true, name: true, archivedAt: true } },
  paymentMethod: { select: { id: true, name: true, archivedAt: true } },
  paidBy: memberSelect,
} satisfies Prisma.RecurringExpenseInclude;

export type RuleWithRelations = Prisma.RecurringExpenseGetPayload<{ include: typeof ruleInclude }>;

export type RuleWriteData = {
  name: string;
  categoryId: string;
  paymentMethodId: string | null;
  paidByMemberId: string | null;
  amount: string;
  frequency: RecurrenceFrequency;
  intervalCount: number;
  dayOfMonth: number | null;
  weekday: number | null;
  startDate: string;
  endDate: string | null;
  autoConfirm: boolean;
};

function toDbFields(data: Partial<RuleWriteData>) {
  const { startDate, endDate, ...rest } = data;
  return {
    ...rest,
    ...(startDate !== undefined ? { startDate: toDbDate(startDate) } : {}),
    ...(endDate !== undefined ? { endDate: endDate === null ? null : toDbDate(endDate) } : {}),
  };
}

@Injectable()
export class RecurringExpensesRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(
    householdId: string,
    status: RecurringExpenseStatus | undefined,
    db: DbClient = this.prisma,
  ): Promise<RuleWithRelations[]> {
    return db.recurringExpense.findMany({
      where: { householdId, ...(status ? { status } : {}) },
      include: ruleInclude,
      orderBy: [{ status: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    });
  }

  findById(
    householdId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<RuleWithRelations | null> {
    return db.recurringExpense.findFirst({ where: { id, householdId }, include: ruleInclude });
  }

  /** Row lock for edits and lifecycle changes; must run inside a transaction. */
  async lockForUpdate(
    householdId: string,
    id: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const rows = await tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`
        SELECT id FROM "recurring_expenses"
        WHERE id = ${id}::uuid AND household_id = ${householdId}::uuid
        FOR UPDATE
      `,
    );
    return rows.length > 0;
  }

  /** Serializes the active-rule limit check per household until the transaction ends. */
  async lockActiveRuleCount(householdId: string, tx: Prisma.TransactionClient): Promise<void> {
    await tx.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`recurring_expenses:${householdId}`}))`,
    );
  }

  countActive(householdId: string, db: DbClient = this.prisma): Promise<number> {
    return db.recurringExpense.count({ where: { householdId, status: 'ACTIVE' } });
  }

  create(
    data: RuleWriteData & { id: string; householdId: string; createdByMemberId: string },
    db: DbClient = this.prisma,
  ): Promise<RuleWithRelations> {
    return db.recurringExpense.create({
      data: {
        id: data.id,
        householdId: data.householdId,
        createdByMemberId: data.createdByMemberId,
        name: data.name,
        categoryId: data.categoryId,
        paymentMethodId: data.paymentMethodId,
        paidByMemberId: data.paidByMemberId,
        amount: data.amount,
        frequency: data.frequency,
        intervalCount: data.intervalCount,
        dayOfMonth: data.dayOfMonth,
        weekday: data.weekday,
        startDate: toDbDate(data.startDate),
        endDate: data.endDate === null ? null : toDbDate(data.endDate),
        autoConfirm: data.autoConfirm,
        status: 'ACTIVE',
      },
      include: ruleInclude,
    });
  }

  update(
    id: string,
    data: Partial<RuleWriteData> & { status?: RecurringExpenseStatus },
    db: DbClient = this.prisma,
  ): Promise<RuleWithRelations> {
    return db.recurringExpense.update({
      where: { id },
      data: toDbFields(data),
      include: ruleInclude,
    });
  }
}
