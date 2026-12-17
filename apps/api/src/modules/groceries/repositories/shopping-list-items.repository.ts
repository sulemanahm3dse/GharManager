import { Injectable } from '@nestjs/common';
import { type Prisma, type ShoppingListItem } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';

@Injectable()
export class ShoppingListItemsRepository {
  constructor(private readonly prisma: PrismaService) {}

  countForList(shoppingListId: string, db: DbClient = this.prisma): Promise<number> {
    return db.shoppingListItem.count({ where: { shoppingListId } });
  }

  maxSortOrder(shoppingListId: string, db: DbClient = this.prisma): Promise<number> {
    return db.shoppingListItem
      .aggregate({ where: { shoppingListId }, _max: { sortOrder: true } })
      .then((a) => a._max.sortOrder ?? -1);
  }

  findById(
    householdId: string,
    shoppingListId: string,
    itemId: string,
    db: DbClient = this.prisma,
  ): Promise<ShoppingListItem | null> {
    return db.shoppingListItem.findFirst({
      where: { id: itemId, householdId, shoppingListId },
    });
  }

  createMany(
    rows: Array<{
      id: string;
      householdId: string;
      shoppingListId: string;
      name: string;
      normalizedName: string;
      quantity: string;
      unit: string | null;
      estimatedPrice: string | null;
      sortOrder: number;
    }>,
    db: DbClient = this.prisma,
  ) {
    return db.shoppingListItem.createMany({
      data: rows.map((r) => ({
        id: r.id,
        householdId: r.householdId,
        shoppingListId: r.shoppingListId,
        name: r.name,
        normalizedName: r.normalizedName,
        quantity: r.quantity,
        unit: r.unit,
        estimatedPrice: r.estimatedPrice,
        sortOrder: r.sortOrder,
        isPurchased: false,
      })),
    });
  }

  update(
    id: string,
    data: Partial<{
      name: string;
      normalizedName: string;
      quantity: string;
      unit: string | null;
      estimatedPrice: string | null;
      actualPrice: string | null;
      isPurchased: boolean;
      purchasedAt: Date | null;
    }>,
    db: DbClient = this.prisma,
  ): Promise<ShoppingListItem> {
    return db.shoppingListItem.update({ where: { id }, data });
  }

  delete(id: string, db: DbClient = this.prisma): Promise<ShoppingListItem> {
    return db.shoppingListItem.delete({ where: { id } });
  }

  listForList(
    shoppingListId: string,
    db: DbClient = this.prisma,
  ): Promise<ShoppingListItem[]> {
    return db.shoppingListItem.findMany({
      where: { shoppingListId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  /** Frequent items: completed lists only, last 180 days, ≥2 lists, top 30. */
  async frequentItems(
    householdId: string,
    since: Date,
  ): Promise<
    Array<{
      normalizedName: string;
      name: string;
      quantity: Prisma.Decimal;
      unit: string | null;
      actualPrice: Prisma.Decimal | null;
      listCount: bigint;
    }>
  > {
    return this.prisma.$queryRaw`
      SELECT
        i.normalized_name AS "normalizedName",
        (array_agg(i.name ORDER BY l.completed_at DESC NULLS LAST, i.updated_at DESC))[1] AS name,
        (array_agg(i.quantity ORDER BY l.completed_at DESC NULLS LAST, i.updated_at DESC))[1] AS quantity,
        (array_agg(i.unit ORDER BY l.completed_at DESC NULLS LAST, i.updated_at DESC))[1] AS unit,
        (array_agg(i.actual_price ORDER BY l.completed_at DESC NULLS LAST, i.updated_at DESC)
          FILTER (WHERE i.actual_price IS NOT NULL))[1] AS "actualPrice",
        COUNT(DISTINCT i.shopping_list_id) AS "listCount"
      FROM shopping_list_items i
      JOIN shopping_lists l ON l.id = i.shopping_list_id
      WHERE i.household_id = ${householdId}::uuid
        AND l.status = 'COMPLETED'
        AND l.completed_at >= ${since}
        AND i.is_purchased = true
      GROUP BY i.normalized_name
      HAVING COUNT(DISTINCT i.shopping_list_id) >= 2
      ORDER BY COUNT(DISTINCT i.shopping_list_id) DESC, i.normalized_name ASC
      LIMIT 30
    `;
  }
}
