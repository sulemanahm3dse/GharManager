import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type MaintenanceTask,
  type MaintenanceTaskStatus,
  type RecurrenceBasis,
  type RecurrenceUnit,
} from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';
import { toDbDate } from '../../expenses/domain/expense-date';

export const taskWithCompletionsInclude = {
  completions: {
    orderBy: [{ completedOn: 'desc' as const }, { createdAt: 'desc' as const }],
  },
};

export type MaintenanceTaskWithCompletions = Prisma.MaintenanceTaskGetPayload<{
  include: typeof taskWithCompletionsInclude;
}>;

export type TaskListFilters = {
  status?: MaintenanceTaskStatus;
  overdue?: boolean;
  category?: string;
  from?: string;
  to?: string;
  today: string;
};

@Injectable()
export class MaintenanceTasksRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(
    householdId: string,
    filters: TaskListFilters,
    db: DbClient = this.prisma,
  ): Promise<MaintenanceTask[]> {
    const where: Prisma.MaintenanceTaskWhereInput = { householdId };
    if (filters.status) where.status = filters.status;
    if (filters.category) {
      where.category = { equals: filters.category, mode: 'insensitive' };
    }
    if (filters.from || filters.to) {
      where.dueDate = {
        ...(filters.from ? { gte: toDbDate(filters.from) } : {}),
        ...(filters.to ? { lte: toDbDate(filters.to) } : {}),
      };
    }
    if (filters.overdue === true) {
      where.status = 'PENDING';
      where.dueDate = {
        ...(typeof where.dueDate === 'object' && where.dueDate !== null ? where.dueDate : {}),
        lt: toDbDate(filters.today),
      };
    } else if (filters.overdue === false) {
      where.OR = [
        { status: { not: 'PENDING' } },
        { dueDate: { gte: toDbDate(filters.today) } },
      ];
    }

    return db.maintenanceTask.findMany({
      where,
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
    });
  }

  countPending(householdId: string, db: DbClient = this.prisma): Promise<number> {
    return db.maintenanceTask.count({ where: { householdId, status: 'PENDING' } });
  }

  findById(
    householdId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<MaintenanceTaskWithCompletions | null> {
    return db.maintenanceTask.findFirst({
      where: { id, householdId },
      include: taskWithCompletionsInclude,
    });
  }

  findHeader(
    householdId: string,
    id: string,
    db: DbClient = this.prisma,
  ): Promise<MaintenanceTask | null> {
    return db.maintenanceTask.findFirst({ where: { id, householdId } });
  }

  async lockForUpdate(
    householdId: string,
    id: string,
    tx: Prisma.TransactionClient,
  ): Promise<{ id: string; status: MaintenanceTaskStatus } | null> {
    const rows = await tx.$queryRaw<{ id: string; status: MaintenanceTaskStatus }[]>(
      Prisma.sql`
        SELECT id, status FROM "maintenance_tasks"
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
      title: string;
      category: string;
      description: string | null;
      dueDate: string;
      estimatedCost: string | null;
      recurrenceUnit: RecurrenceUnit | null;
      recurrenceEvery: number | null;
      recurrenceBasis: RecurrenceBasis | null;
      recurrenceAnchorDay: number | null;
      createdByMemberId: string;
    },
    db: DbClient = this.prisma,
  ): Promise<MaintenanceTask> {
    return db.maintenanceTask.create({
      data: {
        id: data.id,
        householdId: data.householdId,
        title: data.title,
        category: data.category,
        description: data.description,
        dueDate: toDbDate(data.dueDate),
        estimatedCost: data.estimatedCost,
        recurrenceUnit: data.recurrenceUnit,
        recurrenceEvery: data.recurrenceEvery,
        recurrenceBasis: data.recurrenceBasis,
        recurrenceAnchorDay: data.recurrenceAnchorDay,
        createdByMemberId: data.createdByMemberId,
        status: 'PENDING',
      },
    });
  }

  update(
    id: string,
    data: Partial<{
      title: string;
      category: string;
      description: string | null;
      dueDate: string;
      estimatedCost: string | null;
      recurrenceUnit: RecurrenceUnit | null;
      recurrenceEvery: number | null;
      recurrenceBasis: RecurrenceBasis | null;
      recurrenceAnchorDay: number | null;
      status: MaintenanceTaskStatus;
    }>,
    db: DbClient = this.prisma,
  ): Promise<MaintenanceTaskWithCompletions> {
    const { dueDate, ...rest } = data;
    return db.maintenanceTask.update({
      where: { id },
      data: {
        ...rest,
        ...(dueDate !== undefined ? { dueDate: toDbDate(dueDate) } : {}),
      },
      include: taskWithCompletionsInclude,
    });
  }
}
