import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BudgetsModule } from '../budgets/budgets.module';
import { HouseholdsRepository } from '../households/repositories/households.repository';
import { NotificationsController } from './controllers/notifications.controller';
import { NotificationPreferencesController } from './controllers/notification-preferences.controller';
import { PushController } from './controllers/push.controller';
import { NotificationPreferencesRepository } from './repositories/notification-preferences.repository';
import { NotificationsRepository } from './repositories/notifications.repository';
import { PushSubscriptionsRepository } from './repositories/push-subscriptions.repository';
import { BudgetAlertService } from './services/budget-alert.service';
import { NotificationPreferencesService } from './services/notification-preferences.service';
import { NotificationsService } from './services/notifications.service';
import { PushService } from './services/push.service';

@Module({
  imports: [AuthModule, forwardRef(() => BudgetsModule)],
  controllers: [
    NotificationsController,
    NotificationPreferencesController,
    PushController,
  ],
  providers: [
    NotificationsService,
    NotificationPreferencesService,
    PushService,
    BudgetAlertService,
    NotificationsRepository,
    NotificationPreferencesRepository,
    PushSubscriptionsRepository,
    HouseholdsRepository,
  ],
  exports: [
    NotificationsService,
    BudgetAlertService,
    NotificationPreferencesRepository,
  ],
})
export class NotificationsModule {}
