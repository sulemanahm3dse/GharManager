import { Injectable } from '@nestjs/common';
import { type PaymentMethod, type PaymentMethodType } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';

export type PaymentMethodUpdateData = Partial<{
  name: string;
  type: PaymentMethodType;
  isActive: boolean;
  archivedAt: Date | null;
}>;

@Injectable()
export class PaymentMethodsRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(householdId: string, includeArchived: boolean, db: DbClient = this.prisma) {
    return db.paymentMethod.findMany({
      where: { householdId, ...(includeArchived ? {} : { archivedAt: null }) },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  listByIds(householdId: string, ids: string[], db: DbClient = this.prisma) {
    return db.paymentMethod.findMany({ where: { householdId, id: { in: ids } } });
  }

  findById(
    householdId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<PaymentMethod | null> {
    return db.paymentMethod.findFirst({ where: { id, householdId } });
  }

  findActiveByName(
    householdId: string,
    name: string,
    excludeId?: string,
    db: DbClient = this.prisma,
  ) {
    return db.paymentMethod.findFirst({
      where: {
        householdId,
        archivedAt: null,
        name: { equals: name, mode: 'insensitive' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
  }

  create(
    data: { id: string; householdId: string; name: string; type: PaymentMethodType },
    db: DbClient = this.prisma,
  ) {
    return db.paymentMethod.create({
      data: {
        id: data.id,
        householdId: data.householdId,
        name: data.name,
        type: data.type,
        isActive: true,
      },
    });
  }

  update(id: string, data: PaymentMethodUpdateData, db: DbClient = this.prisma) {
    return db.paymentMethod.update({ where: { id }, data });
  }

  countLiveRecurringRules(
    householdId: string,
    paymentMethodId: string,
    db: DbClient = this.prisma,
  ) {
    return db.recurringExpense.count({
      where: { householdId, paymentMethodId, status: { not: 'ENDED' } },
    });
  }
}
