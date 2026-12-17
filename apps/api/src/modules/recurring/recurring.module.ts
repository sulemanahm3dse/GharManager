import { Module } from '@nestjs/common';
import { HouseholdGuard } from '../../common/guards/household.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { HouseholdsRepository } from '../households/repositories/households.repository';
import { RecurringExpensesController } from './controllers/recurring-expenses.controller';
import { RecurringOccurrencesController } from './controllers/recurring-occurrences.controller';
import { RecurringExpensesRepository } from './repositories/recurring-expenses.repository';
import { RecurringOccurrencesRepository } from './repositories/recurring-occurrences.repository';
import { RecurringOccurrencesService } from './services/recurring-occurrences.service';
import { RecurringRulesService } from './services/recurring-rules.service';
import { ReferenceChecksService } from './services/reference-checks.service';

@Module({
  imports: [AuthModule, CatalogModule, ExpensesModule],
  controllers: [RecurringExpensesController, RecurringOccurrencesController],
  providers: [
    RecurringRulesService,
    RecurringOccurrencesService,
    ReferenceChecksService,
    RecurringExpensesRepository,
    RecurringOccurrencesRepository,
    HouseholdsRepository,
    HouseholdGuard,
    RolesGuard,
  ],
  exports: [
    RecurringOccurrencesService,
    RecurringOccurrencesRepository,
    RecurringExpensesRepository,
  ],
})
export class RecurringModule {}
