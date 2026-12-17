import { Injectable } from '@nestjs/common';
import { type MaintenanceCompletion, type Prisma } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';
import { toDbDate } from '../../expenses/domain/expense-date';

@Injectable()
export class MaintenanceCompletionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(
    householdId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<MaintenanceCompletion | null> {
    return db.maintenanceCompletion.findFirst({ where: { id, householdId } });
  }

  findLatestActive(
    maintenanceTaskId: string,
    db: DbClient = this.prisma,
  ): Promise<MaintenanceCompletion | null> {
    return db.maintenanceCompletion.findFirst({
      where: { maintenanceTaskId, status: 'ACTIVE' },
      orderBy: [{ completedOn: 'desc' }, { createdAt: 'desc' }],
    });
  }

  create(
    data: {
      id: string;
      householdId: string;
      maintenanceTaskId: string;
      completedOn: string;
      actualCost: string | null;
      expenseId: string | null;
      notes: string | null;
      previousDueDate: string;
      completedByMemberId: string;
    },
    db: DbClient = this.prisma,
  ): Promise<MaintenanceCompletion> {
    return db.maintenanceCompletion.create({
      data: {
        id: data.id,
        householdId: data.householdId,
        maintenanceTaskId: data.maintenanceTaskId,
        completedOn: toDbDate(data.completedOn),
        actualCost: data.actualCost,
        expenseId: data.expenseId,
        notes: data.notes,
        previousDueDate: toDbDate(data.previousDueDate),
        completedByMemberId: data.completedByMemberId,
        status: 'ACTIVE',
      },
    });
  }

  markVoid(
    id: string,
    data: { voidedAt: Date; voidedByMemberId: string; voidReason: string },
    db: DbClient = this.prisma,
  ): Promise<MaintenanceCompletion> {
    return db.maintenanceCompletion.update({
      where: { id },
      data: { status: 'VOID', ...data },
    });
  }
}
