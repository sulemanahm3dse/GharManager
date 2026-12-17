import { Module } from '@nestjs/common';
import { HouseholdGuard } from '../../common/guards/household.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { CategoriesController } from './controllers/categories.controller';
import { PaymentMethodsController } from './controllers/payment-methods.controller';
import { ExpenseCategoriesRepository } from './repositories/expense-categories.repository';
import { PaymentMethodsRepository } from './repositories/payment-methods.repository';
import { HouseholdCatalogSeed } from './seed/household-catalog.seed';
import { CategoriesService } from './services/categories.service';
import { PaymentMethodsService } from './services/payment-methods.service';

@Module({
  imports: [AuthModule],
  controllers: [CategoriesController, PaymentMethodsController],
  providers: [
    CategoriesService,
    PaymentMethodsService,
    ExpenseCategoriesRepository,
    PaymentMethodsRepository,
    HouseholdCatalogSeed,
    HouseholdGuard,
    RolesGuard,
  ],
  exports: [HouseholdCatalogSeed, ExpenseCategoriesRepository, PaymentMethodsRepository],
})
export class CatalogModule {}
