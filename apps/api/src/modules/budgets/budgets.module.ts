import { Module, forwardRef } from '@nestjs/common';
import { HouseholdGuard } from '../../common/guards/household.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { BudgetsController } from './controllers/budgets.controller';
import { BudgetsRepository } from './repositories/budgets.repository';
import { BudgetsService } from './services/budgets.service';

@Module({
  imports: [AuthModule, CatalogModule, forwardRef(() => ExpensesModule)],
  controllers: [BudgetsController],
  providers: [BudgetsService, BudgetsRepository, HouseholdGuard, RolesGuard],
  exports: [BudgetsService, BudgetsRepository],
})
export class BudgetsModule {}
