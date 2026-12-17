import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../../common/db/prisma.service';

/** Soft-delete only in Phase 3; hard FK cascade purge stays a no-op stub past purgeAfter. */
const INTERVAL_MS = 60 * 60 * 1000;

@Injectable()
export class HouseholdPurgeStubService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(HouseholdPurgeStubService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.tick();
    }, INTERVAL_MS);
    void this.tick();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick() {
    try {
      const due = await this.prisma.household.findMany({
        where: {
          deletedAt: { not: null },
          purgeAfter: { lte: new Date() },
        },
        select: { id: true, name: true, purgeAfter: true },
        take: 50,
      });
      for (const h of due) {
        this.logger.log(
          `Purge stub: household ${h.id} (${h.name}) past purgeAfter ${h.purgeAfter?.toISOString()} — hard delete not implemented`,
        );
      }
    } catch (err) {
      this.logger.warn(`Purge stub tick failed: ${(err as Error).message}`);
    }
  }
}
