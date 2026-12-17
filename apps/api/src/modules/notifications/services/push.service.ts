import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import { ErrorCodes, type PushSubscriptionInput } from '@gharmanager/shared';
import { AppConfigService } from '../../../config/app-config.service';
import { DomainError } from '../../../common/errors/domain-error';
import { PushSubscriptionsRepository } from '../repositories/push-subscriptions.repository';

@Injectable()
export class PushService {
  constructor(
    private readonly config: AppConfigService,
    private readonly subscriptions: PushSubscriptionsRepository,
  ) {}

  publicKey() {
    if (!this.config.features.push || !this.config.vapid.publicKey) {
      throw new DomainError(
        ErrorCodes.FEATURE_UNAVAILABLE,
        'Push notifications are not configured',
        503,
      );
    }
    return { publicKey: this.config.vapid.publicKey };
  }

  async register(userId: string, body: PushSubscriptionInput) {
    if (!this.config.features.push) {
      throw new DomainError(
        ErrorCodes.FEATURE_UNAVAILABLE,
        'Push notifications are not configured',
        503,
      );
    }
    const row = await this.subscriptions.upsert({
      id: uuidv7(),
      userId,
      endpoint: body.endpoint,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
      userAgent: body.userAgent,
    });
    return { id: row.id };
  }

  async remove(userId: string, id: string) {
    const row = await this.subscriptions.findOwned(userId, id);
    if (!row) throw DomainError.notFound();
    await this.subscriptions.revoke(id);
  }
}
