import { Injectable } from '@nestjs/common';
import { type ExpenseCategory } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';

export type CategoryUpdateData = Partial<{
  name: string;
  color: string | null;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  archivedAt: Date | null;
}>;

@Injectable()
export class ExpenseCategoriesRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(householdId: string, includeArchived: boolean, db: DbClient = this.prisma) {
    return db.expenseCategory.findMany({
      where: { householdId, ...(includeArchived ? {} : { archivedAt: null }) },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  listByIds(householdId: string, ids: string[], db: DbClient = this.prisma) {
    return db.expenseCategory.findMany({ where: { householdId, id: { in: ids } } });
  }

  findById(
    householdId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<ExpenseCategory | null> {
    return db.expenseCategory.findFirst({ where: { id, householdId } });
  }

  findBySystemKey(
    householdId: string,
    systemKey: string,
    db: DbClient = this.prisma,
  ): Promise<ExpenseCategory | null> {
    return db.expenseCategory.findFirst({ where: { householdId, systemKey } });
  }

  findActiveByName(
    householdId: string,
    name: string,
    excludeId?: string,
    db: DbClient = this.prisma,
  ) {
    return db.expenseCategory.findFirst({
      where: {
        householdId,
        archivedAt: null,
        name: { equals: name, mode: 'insensitive' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
  }

  countCustomActive(householdId: string, db: DbClient = this.prisma) {
    return db.expenseCategory.count({
      where: { householdId, systemKey: null, archivedAt: null },
    });
  }

  async nextSortOrder(householdId: string, db: DbClient = this.prisma): Promise<number> {
    const agg = await db.expenseCategory.aggregate({
      where: { householdId },
      _max: { sortOrder: true },
    });
    return (agg._max.sortOrder ?? -1) + 1;
  }

  create(
    data: {
      id: string;
      householdId: string;
      name: string;
      color?: string | null;
      icon?: string | null;
      sortOrder: number;
    },
    db: DbClient = this.prisma,
  ) {
    return db.expenseCategory.create({
      data: {
        id: data.id,
        householdId: data.householdId,
        name: data.name,
        color: data.color ?? null,
        icon: data.icon ?? null,
        sortOrder: data.sortOrder,
        isActive: true,
      },
    });
  }

  update(id: string, data: CategoryUpdateData, db: DbClient = this.prisma) {
    return db.expenseCategory.update({ where: { id }, data });
  }

  /** References that block archiving (doc 05 section 10): live recurring rules and current or future budgets. */
  async countBlockingReferences(
    householdId: string,
    categoryId: string,
    fromMonth: Date,
    db: DbClient = this.prisma,
  ): Promise<{ recurringRules: number; budgetCategories: number }> {
    const [recurringRules, budgetCategories] = await Promise.all([
      db.recurringExpense.count({
        where: { householdId, categoryId, status: { not: 'ENDED' } },
      }),
      db.budgetCategory.count({
        where: { householdId, categoryId, budget: { month: { gte: fromMonth } } },
      }),
    ]);
    return { recurringRules, budgetCategories };
  }
}
