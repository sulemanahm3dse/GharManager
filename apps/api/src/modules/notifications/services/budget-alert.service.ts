import { Injectable, Logger } from '@nestjs/common';
import { yearMonthOf, type DateOnly } from '@gharmanager/shared';
import { AppConfigService } from '../../../config/app-config.service';
import { BudgetsService } from '../../budgets/services/budgets.service';
import { HouseholdsRepository } from '../../households/repositories/households.repository';
import { NotificationPreferencesRepository } from '../repositories/notification-preferences.repository';
import { NotificationsService } from './notifications.service';

@Injectable()
export class BudgetAlertService {
  private readonly logger = new Logger(BudgetAlertService.name);

  constructor(
    private readonly budgets: BudgetsService,
    private readonly households: HouseholdsRepository,
    private readonly prefs: NotificationPreferencesRepository,
    private readonly notifications: NotificationsService,
    private readonly config: AppConfigService,
  ) {}

  /** Fire-and-forget safe: failures are logged, never thrown to money paths. */
  async evaluate(householdId: string, today: string): Promise<void> {
    try {
      const month = yearMonthOf(today as DateOnly);
      const view = await this.budgets.viewForMonth(
        {
          userId: '',
          memberId: '',
          householdId,
          role: 'MEMBER',
          today,
        },
        month,
      );
      if (!view) return;

      const status = view.status as string;
      if (status !== 'WARNING' && status !== 'EXCEEDED') return;

      const threshold = status === 'EXCEEDED' ? 100 : 80;
      const dedupeKey = `BUDGET_${threshold}:${month}:TOTAL:${view.totalAmount}`;
      const title =
        status === 'EXCEEDED'
          ? `Budget exceeded for ${month}`
          : `Budget at ${view.utilizationPct ?? threshold}% for ${month}`;
      const body = `Spent ${view.spentTotal} of ${view.totalAmount}`;

      const members = await this.households.listMembers(householdId, 'ACTIVE');
      for (const member of members) {
        if (member.role === 'MEMBER') continue; // A24-style: owners/admins for budget alerts
        const pref = await this.prefs.getOrCreate(member.userId, householdId);
        await this.notifications.createInbox({
          userId: member.userId,
          householdId,
          type: 'BUDGET_ALERT',
          title,
          body,
          entityType: 'BUDGET',
          entityId: null,
          dedupeKey,
          pushEnabled: pref.pushEnabled,
          emailEnabled: pref.emailEnabled,
          pushFeature: this.config.features.push,
          emailFeature: this.config.features.email,
        });
      }
    } catch (err) {
      this.logger.warn(
        `Budget alert failed for ${householdId}: ${(err as Error).message}`,
      );
    }
  }
}
