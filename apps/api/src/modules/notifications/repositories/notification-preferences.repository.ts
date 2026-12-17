import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import { PrismaService } from '../../../common/db/prisma.service';
import { type DbClient } from '../../../common/db/unit-of-work';

function parseTime(value: string | null | undefined): Date | null {
  if (!value) return null;
  const [h, m] = value.split(':').map(Number);
  const d = new Date(Date.UTC(1970, 0, 1, h ?? 0, m ?? 0, 0));
  return d;
}

function formatTime(value: Date | null): string | null {
  if (!value) return null;
  const h = value.getUTCHours().toString().padStart(2, '0');
  const m = value.getUTCMinutes().toString().padStart(2, '0');
  return `${h}:${m}`;
}

@Injectable()
export class NotificationPreferencesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getOrCreate(userId: string, householdId: string, db: DbClient = this.prisma) {
    const existing = await db.notificationPreference.findUnique({
      where: { userId_householdId: { userId, householdId } },
    });
    if (existing) return existing;
    return db.notificationPreference.create({
      data: {
        id: uuidv7(),
        userId,
        householdId,
        pushEnabled: true,
        emailEnabled: false,
        billLeadDays: 3,
      },
    });
  }

  async update(
    userId: string,
    householdId: string,
    data: {
      pushEnabled?: boolean;
      emailEnabled?: boolean;
      billLeadDays?: number;
      quietStart?: string | null;
      quietEnd?: string | null;
    },
    db: DbClient = this.prisma,
  ) {
    await this.getOrCreate(userId, householdId, db);
    return db.notificationPreference.update({
      where: { userId_householdId: { userId, householdId } },
      data: {
        ...(data.pushEnabled !== undefined ? { pushEnabled: data.pushEnabled } : {}),
        ...(data.emailEnabled !== undefined ? { emailEnabled: data.emailEnabled } : {}),
        ...(data.billLeadDays !== undefined ? { billLeadDays: data.billLeadDays } : {}),
        ...(data.quietStart !== undefined ? { quietStart: parseTime(data.quietStart) } : {}),
        ...(data.quietEnd !== undefined ? { quietEnd: parseTime(data.quietEnd) } : {}),
      },
    });
  }

  toDto(row: {
    householdId: string;
    pushEnabled: boolean;
    emailEnabled: boolean;
    billLeadDays: number;
    quietStart: Date | null;
    quietEnd: Date | null;
  }) {
    return {
      householdId: row.householdId,
      pushEnabled: row.pushEnabled,
      emailEnabled: row.emailEnabled,
      billLeadDays: row.billLeadDays,
      quietStart: formatTime(row.quietStart),
      quietEnd: formatTime(row.quietEnd),
    };
  }

  async leadDaysForHousehold(householdId: string, db: DbClient = this.prisma): Promise<number> {
    const rows = await db.notificationPreference.findMany({
      where: { householdId },
      select: { billLeadDays: true },
      take: 20,
    });
    if (rows.length === 0) return 3;
    return Math.max(...rows.map((r) => r.billLeadDays));
  }
}
