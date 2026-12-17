import { Module } from '@nestjs/common';
import { AuditModule } from '../../common/audit/audit.module';
import { HouseholdGuard } from '../../common/guards/household.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { BudgetsModule } from '../budgets/budgets.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { RecurringModule } from '../recurring/recurring.module';
import { UtilitiesModule } from '../utilities/utilities.module';
import { ReportsController } from './controllers/reports.controller';
import { ReportsAnalyticsService } from './services/reports-analytics.service';
import { ReportsPdfService } from './services/reports-pdf.service';
import { ReportsService } from './services/reports.service';

@Module({
  imports: [
    AuthModule,
    AuditModule,
    CatalogModule,
    ExpensesModule,
    BudgetsModule,
    UtilitiesModule,
    RecurringModule,
  ],
  controllers: [ReportsController],
  providers: [
    ReportsService,
    ReportsAnalyticsService,
    ReportsPdfService,
    HouseholdGuard,
    RolesGuard,
  ],
})
export class ReportsModule {}
