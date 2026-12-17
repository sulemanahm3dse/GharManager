import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';
import { toDbDate } from '../../expenses/domain/expense-date';

export const budgetInclude = {
  categories: {
    include: {
      category: {
        select: { id: true, name: true, archivedAt: true, isActive: true, sortOrder: true },
      },
    },
    orderBy: [{ category: { sortOrder: 'asc' } }, { category: { name: 'asc' } }],
  },
} satisfies Prisma.BudgetInclude;

export type BudgetWithCategories = Prisma.BudgetGetPayload<{ include: typeof budgetInclude }>;

export type BudgetLineInput = { categoryId: string; limitAmount: string; rolloverEnabled: boolean };

/** `YYYY-MM` to the stored first-of-month date. */
export function monthToDb(month: string): Date {
  return toDbDate(`${month}-01`);
}

@Injectable()
export class BudgetsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByMonth(
    householdId: string,
    month: string,
    db: DbClient = this.prisma,
  ): Promise<BudgetWithCategories | null> {
    return db.budget.findUnique({
      where: { householdId_month: { householdId, month: monthToDb(month) } },
      include: budgetInclude,
    });
  }

  /** Row lock on an existing month's plan; must run inside a transaction. */
  async lockByMonth(
    householdId: string,
    month: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const rows = await tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`
        SELECT id FROM "budgets"
        WHERE household_id = ${householdId}::uuid AND month = ${`${month}-01`}::date
        FOR UPDATE
      `,
    );
    return rows.length > 0;
  }

  list(householdId: string, from: string | undefined, to: string | undefined, db: DbClient = this.prisma) {
    return db.budget.findMany({
      where: {
        householdId,
        ...(from || to
          ? {
              month: {
                ...(from ? { gte: monthToDb(from) } : {}),
                ...(to ? { lte: monthToDb(to) } : {}),
              },
            }
          : {}),
      },
      orderBy: { month: 'desc' },
    });
  }

  listWithCategories(
    householdId: string,
    from: string,
    to: string,
    db: DbClient = this.prisma,
  ): Promise<BudgetWithCategories[]> {
    return db.budget.findMany({
      where: {
        householdId,
        month: { gte: monthToDb(from), lte: monthToDb(to) },
      },
      include: budgetInclude,
      orderBy: { month: 'asc' },
    });
  }

  findLatestBefore(
    householdId: string,
    month: string,
    db: DbClient = this.prisma,
  ): Promise<BudgetWithCategories | null> {
    return db.budget.findFirst({
      where: { householdId, month: { lt: monthToDb(month) } },
      include: budgetInclude,
      orderBy: { month: 'desc' },
    });
  }

  async create(
    data: {
      id: string;
      householdId: string;
      month: string;
      totalAmount: string;
      createdByMemberId: string;
      lines: BudgetLineInput[];
    },
    db: DbClient = this.prisma,
  ): Promise<void> {
    await db.budget.create({
      data: {
        id: data.id,
        householdId: data.householdId,
        month: monthToDb(data.month),
        totalAmount: data.totalAmount,
        createdByMemberId: data.createdByMemberId,
      },
    });
    await this.insertLines(data.householdId, data.id, data.lines, db);
  }

  /**
   * Replace the plan: update the total (bumping `updatedAt`) and diff category rows
   * (delete removed, update changed, insert new).
   */
  async replace(
    householdId: string,
    existing: BudgetWithCategories,
    totalAmount: string,
    lines: BudgetLineInput[],
    db: DbClient = this.prisma,
  ): Promise<void> {
    await db.budget.update({ where: { id: existing.id }, data: { totalAmount } });

    const wanted = new Map(lines.map((l) => [l.categoryId, l]));
    const removed = existing.categories.filter((c) => !wanted.has(c.categoryId)).map((c) => c.id);
    if (removed.length > 0) {
      await db.budgetCategory.deleteMany({ where: { householdId, id: { in: removed } } });
    }

    const current = new Map(existing.categories.map((c) => [c.categoryId, c]));
    const inserts: BudgetLineInput[] = [];
    for (const line of lines) {
      const row = current.get(line.categoryId);
      if (!row) {
        inserts.push(line);
      } else if (
        row.limitAmount.toFixed(2) !== line.limitAmount ||
        row.rolloverEnabled !== line.rolloverEnabled
      ) {
        await db.budgetCategory.update({
          where: { id: row.id },
          data: { limitAmount: line.limitAmount, rolloverEnabled: line.rolloverEnabled },
        });
      }
    }
    await this.insertLines(householdId, existing.id, inserts, db);
  }

  async delete(householdId: string, budgetId: string, db: DbClient = this.prisma): Promise<void> {
    await db.budgetCategory.deleteMany({ where: { householdId, budgetId } });
    await db.budget.deleteMany({ where: { householdId, id: budgetId } });
  }

  private async insertLines(
    householdId: string,
    budgetId: string,
    lines: BudgetLineInput[],
    db: DbClient,
  ) {
    if (lines.length === 0) return;
    await db.budgetCategory.createMany({
      data: lines.map((l) => ({
        id: uuidv7(),
        householdId,
        budgetId,
        categoryId: l.categoryId,
        limitAmount: l.limitAmount,
        rolloverEnabled: l.rolloverEnabled,
      })),
    });
  }
}
