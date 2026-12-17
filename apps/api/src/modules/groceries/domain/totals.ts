import { addMoney, type MoneyString } from '@gharmanager/shared';
import { type Prisma } from '@prisma/client';
import { formatMoney } from '../../expenses/mappers/expense.mapper';

export type ItemMoneyFields = {
  estimatedPrice: Prisma.Decimal | null;
  actualPrice: Prisma.Decimal | null;
  isPurchased: boolean;
};

export type ListTotals = {
  estimatedTotal: MoneyString;
  actualTotal: MoneyString;
  remainingEstimated: MoneyString;
  missingEstimateCount: number;
};

export function computeListTotals(items: ItemMoneyFields[]): ListTotals {
  let estimatedTotal = '0.00' as MoneyString;
  let actualTotal = '0.00' as MoneyString;
  let remainingEstimated = '0.00' as MoneyString;
  let missingEstimateCount = 0;

  for (const item of items) {
    if (item.estimatedPrice == null) {
      missingEstimateCount += 1;
    } else {
      const est = formatMoney(item.estimatedPrice) as MoneyString;
      estimatedTotal = addMoney(estimatedTotal, est);
      if (!item.isPurchased) {
        remainingEstimated = addMoney(remainingEstimated, est);
      }
    }
    if (item.isPurchased && item.actualPrice != null) {
      actualTotal = addMoney(actualTotal, formatMoney(item.actualPrice) as MoneyString);
    }
  }

  return { estimatedTotal, actualTotal, remainingEstimated, missingEstimateCount };
}

/** Sum of actual prices on purchased items that have an actual set. */
export function sumPurchasedActuals(items: ItemMoneyFields[]): {
  itemSum: MoneyString;
  purchasedWithActual: number;
  purchasedWithoutActual: number;
} {
  let itemSum = '0.00' as MoneyString;
  let purchasedWithActual = 0;
  let purchasedWithoutActual = 0;
  for (const item of items) {
    if (!item.isPurchased) continue;
    if (item.actualPrice == null) {
      purchasedWithoutActual += 1;
    } else {
      purchasedWithActual += 1;
      itemSum = addMoney(itemSum, formatMoney(item.actualPrice) as MoneyString);
    }
  }
  return { itemSum, purchasedWithActual, purchasedWithoutActual };
}
