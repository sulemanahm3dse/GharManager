import { Module } from '@nestjs/common';
import { HouseholdGuard } from '../../common/guards/household.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { BudgetsModule } from '../budgets/budgets.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { RecurringModule } from '../recurring/recurring.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RemindersModule } from '../reminders/reminders.module';
import { UtilitiesModule } from '../utilities/utilities.module';
import { DashboardController } from './controllers/dashboard.controller';
import { DashboardService } from './services/dashboard.service';

@Module({
  imports: [
    AuthModule,
    CatalogModule,
    ExpensesModule,
    BudgetsModule,
    RecurringModule,
    UtilitiesModule,
    NotificationsModule,
    RemindersModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService, HouseholdGuard, RolesGuard],
})
export class DashboardModule {}
