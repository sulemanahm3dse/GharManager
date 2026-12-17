import { Injectable } from '@nestjs/common';
import { type UtilityProvider, type UtilityType } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';

/** Global rows have `household_id IS NULL`; household rows are visible only to that household. */
function visibleTo(householdId: string) {
  return { OR: [{ householdId: null }, { householdId }] };
}

@Injectable()
export class UtilityProvidersRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(householdId: string, utilityType: UtilityType | undefined, db: DbClient = this.prisma) {
    return db.utilityProvider.findMany({
      where: { ...visibleTo(householdId), isActive: true, ...(utilityType ? { utilityType } : {}) },
      orderBy: [{ utilityType: 'asc' }, { name: 'asc' }],
    });
  }

  findVisible(
    householdId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<UtilityProvider | null> {
    return db.utilityProvider.findFirst({ where: { id, ...visibleTo(householdId) } });
  }

  findVisibleByName(
    householdId: string,
    utilityType: UtilityType,
    name: string,
    db: DbClient = this.prisma,
  ) {
    return db.utilityProvider.findFirst({
      where: { ...visibleTo(householdId), utilityType, name: { equals: name, mode: 'insensitive' } },
    });
  }

  create(
    data: { id: string; householdId: string; name: string; utilityType: UtilityType },
    db: DbClient = this.prisma,
  ) {
    return db.utilityProvider.create({ data: { ...data, isActive: true } });
  }
}
