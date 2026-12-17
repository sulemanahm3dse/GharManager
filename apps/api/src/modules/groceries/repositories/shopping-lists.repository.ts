import { Injectable } from '@nestjs/common';
import { Prisma, type ShoppingList, type ShoppingListStatus } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';
import { toDbDate } from '../../expenses/domain/expense-date';

export const listWithItemsInclude = {
  items: { orderBy: [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }] },
};

export type ShoppingListWithItems = Prisma.ShoppingListGetPayload<{
  include: typeof listWithItemsInclude;
}>;

@Injectable()
export class ShoppingListsRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(
    householdId: string,
    status: ShoppingListStatus | undefined,
    db: DbClient = this.prisma,
  ): Promise<ShoppingListWithItems[]> {
    return db.shoppingList.findMany({
      where: { householdId, ...(status ? { status } : {}) },
      include: listWithItemsInclude,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    });
  }

  countOpen(householdId: string, db: DbClient = this.prisma): Promise<number> {
    return db.shoppingList.count({ where: { householdId, status: 'OPEN' } });
  }

  findById(
    householdId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<ShoppingListWithItems | null> {
    return db.shoppingList.findFirst({
      where: { id, householdId },
      include: listWithItemsInclude,
    });
  }

  findHeader(
    householdId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<ShoppingList | null> {
    return db.shoppingList.findFirst({ where: { id, householdId } });
  }

  /** BR-CON-1: shared lock so completion (FOR UPDATE) waits for in-flight item edits. */
  async lockForShare(
    householdId: string,
    id: string,
    tx: Prisma.TransactionClient,
  ): Promise<{ id: string; status: ShoppingListStatus } | null> {
    const rows = await tx.$queryRaw<{ id: string; status: ShoppingListStatus }[]>(
      Prisma.sql`
        SELECT id, status FROM "shopping_lists"
        WHERE id = ${id}::uuid AND household_id = ${householdId}::uuid
        FOR SHARE
      `,
    );
    return rows[0] ?? null;
  }

  /** Exclusive lock for complete / reopen / archive / delete. */
  async lockForUpdate(
    householdId: string,
    id: string,
    tx: Prisma.TransactionClient,
  ): Promise<{ id: string; status: ShoppingListStatus } | null> {
    const rows = await tx.$queryRaw<{ id: string; status: ShoppingListStatus }[]>(
      Prisma.sql`
        SELECT id, status FROM "shopping_lists"
        WHERE id = ${id}::uuid AND household_id = ${householdId}::uuid
        FOR UPDATE
      `,
    );
    return rows[0] ?? null;
  }

  create(
    data: {
      id: string;
      householdId: string;
      name: string;
      plannedFor: string | null;
      createdByMemberId: string;
    },
    db: DbClient = this.prisma,
  ): Promise<ShoppingList> {
    return db.shoppingList.create({
      data: {
        id: data.id,
        householdId: data.householdId,
        name: data.name,
        plannedFor: data.plannedFor ? toDbDate(data.plannedFor) : null,
        createdByMemberId: data.createdByMemberId,
        status: 'OPEN',
      },
    });
  }

  update(
    id: string,
    data: Partial<{ name: string; plannedFor: string | null }>,
    db: DbClient = this.prisma,
  ): Promise<ShoppingListWithItems> {
    const { plannedFor, ...rest } = data;
    return db.shoppingList.update({
      where: { id },
      data: {
        ...rest,
        ...(plannedFor !== undefined
          ? { plannedFor: plannedFor ? toDbDate(plannedFor) : null }
          : {}),
      },
      include: listWithItemsInclude,
    });
  }

  markCompleted(
    id: string,
    data: { expenseId: string; completedAt: Date },
    db: DbClient = this.prisma,
  ): Promise<ShoppingListWithItems> {
    return db.shoppingList.update({
      where: { id },
      data: {
        status: 'COMPLETED',
        expenseId: data.expenseId,
        completedAt: data.completedAt,
      },
      include: listWithItemsInclude,
    });
  }

  reopen(id: string, db: DbClient = this.prisma): Promise<ShoppingListWithItems> {
    return db.shoppingList.update({
      where: { id },
      data: {
        status: 'OPEN',
        expenseId: null,
        completedAt: null,
      },
      include: listWithItemsInclude,
    });
  }

  archive(id: string, db: DbClient = this.prisma): Promise<ShoppingListWithItems> {
    return db.shoppingList.update({
      where: { id },
      data: { status: 'ARCHIVED' },
      include: listWithItemsInclude,
    });
  }

  delete(id: string, db: DbClient = this.prisma): Promise<ShoppingList> {
    return db.shoppingList.delete({ where: { id } });
  }
}
