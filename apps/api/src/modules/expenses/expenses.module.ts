import { Module, forwardRef } from '@nestjs/common';
import { HouseholdGuard } from '../../common/guards/household.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { HouseholdsRepository } from '../households/repositories/households.repository';
import { NotificationsModule } from '../notifications/notifications.module';
import { ExpensesController } from './controllers/expenses.controller';
import { ExpensesRepository } from './repositories/expenses.repository';
import { ExpenseReportsService } from './services/expense-reports.service';
import { ExpensesService } from './services/expenses.service';

@Module({
  imports: [AuthModule, CatalogModule, forwardRef(() => NotificationsModule)],
  controllers: [ExpensesController],
  providers: [
    ExpensesService,
    ExpenseReportsService,
    ExpensesRepository,
    HouseholdsRepository,
    HouseholdGuard,
    RolesGuard,
  ],
  exports: [ExpensesService, ExpensesRepository],
})
export class ExpensesModule {}
