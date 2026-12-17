import { Injectable } from '@nestjs/common';
import {
  type GrocerySummaryQuery,
  addMoney,
  compareMoney,
  subtractMoney,
} from '@gharmanager/shared';
import { type HouseholdContext } from '../../../common/context/household-context';
import { PrismaService } from '../../../common/db/prisma.service';
import { addDays, toDbDate } from '../../expenses/domain/expense-date';
import { formatMoney } from '../../expenses/mappers/expense.mapper';
import { formatQuantity } from '../mappers/grocery.mapper';
import { ShoppingListItemsRepository } from '../repositories/shopping-list-items.repository';

@Injectable()
export class GroceriesService {
  constructor(
    private readonly items: ShoppingListItemsRepository,
    private readonly prisma: PrismaService,
  ) {}

  async frequentItems(ctx: HouseholdContext) {
    const sinceDate = toDbDate(addDays(ctx.today, -180));
    const rows = await this.items.frequentItems(ctx.householdId, sinceDate);
    return {
      data: rows.map((r) => ({
        name: r.name,
        normalizedName: r.normalizedName,
        quantity: formatQuantity(r.quantity),
        unit: r.unit,
        actualPrice: r.actualPrice ? formatMoney(r.actualPrice) : null,
        listCount: Number(r.listCount),
      })),
    };
  }

  async summary(ctx: HouseholdContext, query: GrocerySummaryQuery) {
    const period = await this.periodStats(ctx.householdId, query.from, query.to);
    const days =
      Math.round(
        (toDbDate(query.to).getTime() - toDbDate(query.from).getTime()) / (24 * 60 * 60 * 1000),
      ) + 1;
    const prevTo = addDays(query.from, -1);
    const prevFrom = addDays(prevTo, -(days - 1));
    const previous = await this.periodStats(ctx.householdId, prevFrom, prevTo);

    return {
      from: query.from,
      to: query.to,
      grocerySpent: period.grocerySpent,
      tripCount: period.tripCount,
      tripTotal: period.tripTotal,
      averageTrip: period.tripCount > 0 ? divideMoney(period.tripTotal, period.tripCount) : null,
      estimateAccuracy: period.estimateAccuracy,
      topItems: period.topItems,
      vsPreviousPeriod: {
        from: prevFrom,
        to: prevTo,
        grocerySpent: previous.grocerySpent,
        tripCount: previous.tripCount,
        tripTotal: previous.tripTotal,
        grocerySpentDelta: subtractMoney(period.grocerySpent, previous.grocerySpent),
      },
    };
  }

  private async periodStats(householdId: string, from: string, to: string) {
    const groceriesCategory = await this.prisma.expenseCategory.findFirst({
      where: { householdId, systemKey: 'GROCERIES' },
      select: { id: true },
    });

    let grocerySpent = '0.00';
    if (groceriesCategory) {
      const spent = await this.prisma.expense.aggregate({
        where: {
          householdId,
          status: 'ACTIVE',
          categoryId: groceriesCategory.id,
          expenseDate: { gte: toDbDate(from), lte: toDbDate(to) },
        },
        _sum: { amount: true },
      });
      grocerySpent = formatMoney(spent._sum.amount);
    }

    const trips = await this.prisma.shoppingList.findMany({
      where: {
        householdId,
        status: 'COMPLETED',
        expenseId: { not: null },
        expense: {
          status: 'ACTIVE',
          expenseDate: { gte: toDbDate(from), lte: toDbDate(to) },
        },
      },
      include: {
        expense: { select: { amount: true } },
        items: {
          where: { isPurchased: true },
          select: { estimatedPrice: true, actualPrice: true, name: true, normalizedName: true },
        },
      },
    });

    let tripTotal = '0.00';
    let accuracyNumerator = '0.00';
    let accuracyDenominator = '0.00';
    let accuracyLists = 0;
    const itemFreq = new Map<string, { name: string; count: number }>();

    for (const trip of trips) {
      if (trip.expense) {
        tripTotal = addMoney(tripTotal, formatMoney(trip.expense.amount));
      }

      const allHaveBoth =
        trip.items.length > 0 &&
        trip.items.every((i) => i.estimatedPrice != null && i.actualPrice != null);
      if (allHaveBoth) {
        accuracyLists += 1;
        for (const item of trip.items) {
          accuracyNumerator = addMoney(accuracyNumerator, formatMoney(item.actualPrice));
          accuracyDenominator = addMoney(accuracyDenominator, formatMoney(item.estimatedPrice));
        }
      }

      for (const item of trip.items) {
        const existing = itemFreq.get(item.normalizedName);
        if (existing) existing.count += 1;
        else itemFreq.set(item.normalizedName, { name: item.name, count: 1 });
      }
    }

    const topItems = [...itemFreq.values()]
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 10)
      .map((i) => ({ name: i.name, purchaseCount: i.count }));

    let estimateAccuracy: number | null = null;
    if (accuracyLists > 0 && compareMoney(accuracyDenominator, '0') > 0) {
      estimateAccuracy =
        Math.round((Number(accuracyNumerator) / Number(accuracyDenominator)) * 1000) / 1000;
    }

    return {
      grocerySpent,
      tripCount: trips.length,
      tripTotal,
      estimateAccuracy,
      topItems,
    };
  }
}

function divideMoney(total: string, count: number): string {
  const [intPart = '0', frac = '00'] = total.split('.');
  const scaled = BigInt(intPart) * 100n + BigInt((frac + '00').slice(0, 2));
  const avg = scaled / BigInt(count);
  return `${avg / 100n}.${(avg % 100n).toString().padStart(2, '0')}`;
}
