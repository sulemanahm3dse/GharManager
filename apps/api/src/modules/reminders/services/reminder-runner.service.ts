import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { todayInTimezone } from '@gharmanager/shared';
import { AppConfigService } from '../../../config/app-config.service';
import { ClockService } from '../../../common/clock/clock.service';
import { HouseholdsRepository } from '../../households/repositories/households.repository';
import { NotificationPreferencesRepository } from '../../notifications/repositories/notification-preferences.repository';
import { NotificationsService } from '../../notifications/services/notifications.service';
import {
  EXPIRED_LAST_ERROR,
  filterRecipientsA38,
  isOccurrenceExpired,
} from '../domain/source-actionable';
import { ReminderOccurrencesRepository } from '../repositories/reminder-occurrences.repository';
import { RemindersRepository } from '../repositories/reminders.repository';
import { ReminderSourceService } from './reminder-source.service';
import { ReminderSyncService } from './reminder-sync.service';

const INTERVAL_MS = 60_000;
const CLAIM_BATCH = 25;
const STALE_MS = 5 * 60_000;

@Injectable()
export class ReminderRunnerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReminderRunnerService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly sync: ReminderSyncService,
    private readonly occurrences: ReminderOccurrencesRepository,
    private readonly reminders: RemindersRepository,
    private readonly sources: ReminderSourceService,
    private readonly notifications: NotificationsService,
    private readonly prefs: NotificationPreferencesRepository,
    private readonly households: HouseholdsRepository,
    private readonly clock: ClockService,
    private readonly config: AppConfigService,
  ) {}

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
    if (this.running) return;
    this.running = true;
    try {
      const today = todayInTimezone(this.clock.now());
      await this.sync.syncAllActive(today);
      await this.deliverDue();
    } catch (err) {
      this.logger.warn(`Reminder tick failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  private async deliverDue() {
    const staleBefore = new Date(Date.now() - STALE_MS);
    const claimed = await this.occurrences.claimDue(CLAIM_BATCH, staleBefore);
    const now = this.clock.now();
    for (const row of claimed) {
      try {
        if (isOccurrenceExpired(row.scheduled_for, now)) {
          await this.occurrences.markCancelled(row.id, EXPIRED_LAST_ERROR);
          continue;
        }

        const reminder = await this.occurrences.findReminder(row.reminder_id);
        if (!reminder || reminder.status !== 'ACTIVE') {
          await this.occurrences.markCancelled(row.id);
          continue;
        }

        const actionable = await this.sources.isActionable(reminder);
        if (!actionable) {
          await this.occurrences.markCancelled(row.id);
          await this.occurrences.cancelPendingForReminder(reminder.id);
          await this.reminders.complete(reminder.id);
          continue;
        }

        const members = await this.households.listMembers(row.household_id, 'ACTIVE');
        const recipients = filterRecipientsA38(reminder, members);

        for (const member of recipients) {
          const pref = await this.prefs.getOrCreate(member.userId, row.household_id);
          await this.notifications.createInbox({
            userId: member.userId,
            householdId: row.household_id,
            type: reminder.type,
            title: reminder.title,
            body: reminder.body,
            entityType: reminder.entityType,
            entityId: reminder.entityId,
            reminderOccurrenceId: row.id,
            pushEnabled: pref.pushEnabled,
            emailEnabled: pref.emailEnabled,
            pushFeature: this.config.features.push,
            emailFeature: this.config.features.email,
          });
        }

        await this.occurrences.markDelivered(row.id);
      } catch (err) {
        const next = new Date(Date.now() + 5 * 60_000);
        await this.occurrences.markFailed(row.id, (err as Error).message, next);
        this.logger.warn(`Deliver failed ${row.id}: ${(err as Error).message}`);
      }
    }
  }
}
