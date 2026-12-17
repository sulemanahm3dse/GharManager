import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_PAYMENT_METHODS,
} from '@gharmanager/shared';
import { type DbClient } from '../../../common/db/unit-of-work';

@Injectable()
export class HouseholdCatalogSeed {
  async seedForHousehold(householdId: string, db: DbClient): Promise<void> {
    await db.expenseCategory.createMany({
      data: DEFAULT_EXPENSE_CATEGORIES.map((c, index) => ({
        id: uuidv7(),
        householdId,
        name: c.name,
        systemKey: c.systemKey,
        sortOrder: index,
        isActive: true,
      })),
    });

    await db.paymentMethod.createMany({
      data: DEFAULT_PAYMENT_METHODS.map((m) => ({
        id: uuidv7(),
        householdId,
        name: m.name,
        type: m.type,
        isActive: true,
      })),
    });
  }
}
