import { Module, forwardRef } from '@nestjs/common';
import { HouseholdGuard } from '../../common/guards/household.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { HouseholdsRepository } from '../households/repositories/households.repository';
import { NotificationsModule } from '../notifications/notifications.module';
import { RecurringModule } from '../recurring/recurring.module';
import { UtilitiesModule } from '../utilities/utilities.module';
import { CalendarController } from './controllers/calendar.controller';
import { RemindersController } from './controllers/reminders.controller';
import { ReminderOccurrencesRepository } from './repositories/reminder-occurrences.repository';
import { RemindersRepository } from './repositories/reminders.repository';
import { CalendarService } from './services/calendar.service';
import { ReminderRunnerService } from './services/reminder-runner.service';
import { ReminderSourceService } from './services/reminder-source.service';
import { ReminderSyncService } from './services/reminder-sync.service';
import { RemindersService } from './services/reminders.service';

@Module({
  imports: [AuthModule, UtilitiesModule, RecurringModule, forwardRef(() => NotificationsModule)],
  controllers: [RemindersController, CalendarController],
  providers: [
    RemindersService,
    ReminderSyncService,
    ReminderSourceService,
    ReminderRunnerService,
    CalendarService,
    RemindersRepository,
    ReminderOccurrencesRepository,
    HouseholdsRepository,
    HouseholdGuard,
    RolesGuard,
  ],
  exports: [ReminderSyncService, CalendarService],
})
export class RemindersModule {}
