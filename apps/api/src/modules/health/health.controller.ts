import { Controller, Get, Inject } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import {
  type HealthLive,
  type HealthReady,
  type PublicConfig,
} from '@gharmanager/shared';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../common/db/prisma.service';
import { STORAGE_SERVICE, type StorageService } from '../../infrastructure/storage/storage.port';

@Controller()
@SkipThrottle()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
  ) {}

  @Get('health/live')
  live(): HealthLive {
    return { status: 'ok' };
  }

  @Get('health/ready')
  async ready(): Promise<HealthReady> {
    let database: 'up' | 'down' = 'down';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      database = 'up';
    } catch {
      database = 'down';
    }

    const storageOk = await this.storage.healthCheck();
    const storage: 'up' | 'down' = storageOk ? 'up' : 'down';
    const status = database === 'up' && storage === 'up' ? 'ok' : 'degraded';

    return {
      status,
      checks: { database, storage },
    };
  }

  @Get('config/public')
  publicConfig(): PublicConfig {
    return {
      features: this.config.features,
      defaults: {
        currency: 'PKR',
        timezone: 'Asia/Karachi',
      },
    };
  }
}
