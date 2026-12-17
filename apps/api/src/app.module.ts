import { Module } from '@nestjs/common';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AppConfigModule } from './config/app-config.module';
import { AppConfigService } from './config/app-config.service';
import { PrismaModule } from './common/db/prisma.module';
import { UnitOfWorkModule } from './common/db/unit-of-work.module';
import { ClockModule } from './common/clock/clock.module';
import { AuditModule } from './common/audit/audit.module';
import { IdempotencyModule } from './common/idempotency/idempotency.module';
import { StorageModule } from './infrastructure/storage/storage.module';
import { MailModule } from './infrastructure/mail/mail.module';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { HouseholdsModule } from './modules/households/households.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { RecurringModule } from './modules/recurring/recurring.module';
import { BudgetsModule } from './modules/budgets/budgets.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { UtilitiesModule } from './modules/utilities/utilities.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { RemindersModule } from './modules/reminders/reminders.module';
import { ReportsModule } from './modules/reports/reports.module';
import { GroceriesModule } from './modules/groceries/groceries.module';
import { MaintenanceModule } from './modules/maintenance/maintenance.module';
import { SuggestionsModule } from './modules/suggestions/suggestions.module';

@Module({
  imports: [
    AppConfigModule,
    ThrottlerModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => [
        {
          ttl: config.throttleTtlMs,
          limit: config.throttleLimit,
        },
      ],
    }),
    PrismaModule,
    UnitOfWorkModule,
    ClockModule,
    AuditModule,
    IdempotencyModule,
    StorageModule,
    MailModule,
    HealthModule,
    AuthModule,
    UsersModule,
    HouseholdsModule,
    CatalogModule,
    ExpensesModule,
    RecurringModule,
    BudgetsModule,
    DashboardModule,
    UtilitiesModule,
    NotificationsModule,
    RemindersModule,
    ReportsModule,
    GroceriesModule,
    MaintenanceModule,
    SuggestionsModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
