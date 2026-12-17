import { Module, forwardRef } from '@nestjs/common';
import { HouseholdGuard } from '../../common/guards/household.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { HouseholdsRepository } from '../households/repositories/households.repository';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReferenceChecksService } from '../recurring/services/reference-checks.service';
import { MeterReadingsController } from './controllers/meter-readings.controller';
import { UtilityAccountsController } from './controllers/utility-accounts.controller';
import { UtilityBillsController } from './controllers/utility-bills.controller';
import { UtilityPaymentsController } from './controllers/utility-payments.controller';
import { UtilityProvidersController } from './controllers/utility-providers.controller';
import { MeterReadingsRepository } from './repositories/meter-readings.repository';
import { UtilityAccountsRepository } from './repositories/utility-accounts.repository';
import { UtilityBillsRepository } from './repositories/utility-bills.repository';
import { UtilityPaymentsRepository } from './repositories/utility-payments.repository';
import { UtilityProvidersRepository } from './repositories/utility-providers.repository';
import { MeterReadingsService } from './services/meter-readings.service';
import { UtilityAccountsService } from './services/utility-accounts.service';
import { UtilityBillsService } from './services/utility-bills.service';
import { UtilityPaymentsService } from './services/utility-payments.service';
import { UtilityProvidersService } from './services/utility-providers.service';

@Module({
  imports: [AuthModule, CatalogModule, ExpensesModule, forwardRef(() => NotificationsModule)],
  controllers: [
    UtilityProvidersController,
    UtilityAccountsController,
    UtilityBillsController,
    UtilityPaymentsController,
    MeterReadingsController,
  ],
  providers: [
    UtilityProvidersService,
    UtilityAccountsService,
    UtilityBillsService,
    UtilityPaymentsService,
    MeterReadingsService,
    UtilityProvidersRepository,
    UtilityAccountsRepository,
    UtilityBillsRepository,
    UtilityPaymentsRepository,
    MeterReadingsRepository,
    ReferenceChecksService,
    HouseholdsRepository,
    HouseholdGuard,
    RolesGuard,
  ],
  exports: [UtilityAccountsRepository, UtilityBillsRepository, UtilityPaymentsRepository],
})
export class UtilitiesModule {}
