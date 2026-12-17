import { Injectable } from '@nestjs/common';
import { type MeterReading } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';
import { toDbDate } from '../../expenses/domain/expense-date';

export type MeterReadingRow = MeterReading;

export type ReadingWriteData = {
  readingDate: string;
  readingValue: string;
  isReset: boolean;
  notes: string | null;
};

@Injectable()
export class MeterReadingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(
    householdId: string,
    accountId: string,
    range: { from?: string; to?: string },
    take: number,
    db: DbClient = this.prisma,
  ): Promise<MeterReading[]> {
    return db.meterReading.findMany({
      where: {
        householdId,
        utilityAccountId: accountId,
        ...(range.from || range.to
          ? {
              readingDate: {
                ...(range.from ? { gte: toDbDate(range.from) } : {}),
                ...(range.to ? { lte: toDbDate(range.to) } : {}),
              },
            }
          : {}),
      },
      orderBy: [{ readingDate: 'asc' }],
      take,
    });
  }

  findById(householdId: string, id: string, db: DbClient = this.prisma): Promise<MeterReading | null> {
    return db.meterReading.findFirst({ where: { id, householdId } });
  }

  findByDate(householdId: string, accountId: string, date: string, db: DbClient = this.prisma) {
    return db.meterReading.findFirst({
      where: { householdId, utilityAccountId: accountId, readingDate: toDbDate(date) },
    });
  }

  findPrevious(
    householdId: string,
    accountId: string,
    date: string,
    excludeId?: string,
    db: DbClient = this.prisma,
  ): Promise<MeterReading | null> {
    return db.meterReading.findFirst({
      where: {
        householdId,
        utilityAccountId: accountId,
        readingDate: { lt: toDbDate(date) },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      orderBy: { readingDate: 'desc' },
    });
  }

  findNext(
    householdId: string,
    accountId: string,
    date: string,
    excludeId?: string,
    db: DbClient = this.prisma,
  ): Promise<MeterReading | null> {
    return db.meterReading.findFirst({
      where: {
        householdId,
        utilityAccountId: accountId,
        readingDate: { gt: toDbDate(date) },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      orderBy: { readingDate: 'asc' },
    });
  }

  create(
    data: ReadingWriteData & {
      id: string;
      householdId: string;
      utilityAccountId: string;
      utilityBillId: string | null;
      recordedByMemberId: string;
    },
    db: DbClient = this.prisma,
  ): Promise<MeterReading> {
    return db.meterReading.create({ data: { ...data, readingDate: toDbDate(data.readingDate) } });
  }

  update(id: string, data: Partial<ReadingWriteData>, db: DbClient = this.prisma): Promise<MeterReading> {
    const { readingDate, ...rest } = data;
    return db.meterReading.update({
      where: { id },
      data: { ...rest, ...(readingDate !== undefined ? { readingDate: toDbDate(readingDate) } : {}) },
    });
  }

  async delete(id: string, db: DbClient = this.prisma): Promise<void> {
    await db.meterReading.delete({ where: { id } });
  }
}
