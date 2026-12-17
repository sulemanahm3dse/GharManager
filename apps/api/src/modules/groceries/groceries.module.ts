import { Module, forwardRef } from '@nestjs/common';
import { HouseholdGuard } from '../../common/guards/household.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { HouseholdsRepository } from '../households/repositories/households.repository';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReferenceChecksService } from '../recurring/services/reference-checks.service';
import { GroceriesController } from './controllers/groceries.controller';
import { ShoppingListsController } from './controllers/shopping-lists.controller';
import { ShoppingListItemsRepository } from './repositories/shopping-list-items.repository';
import { ShoppingListsRepository } from './repositories/shopping-lists.repository';
import { GroceriesService } from './services/groceries.service';
import { ShoppingListsService } from './services/shopping-lists.service';

@Module({
  imports: [AuthModule, CatalogModule, ExpensesModule, forwardRef(() => NotificationsModule)],
  controllers: [ShoppingListsController, GroceriesController],
  providers: [
    ShoppingListsService,
    GroceriesService,
    ShoppingListsRepository,
    ShoppingListItemsRepository,
    ReferenceChecksService,
    HouseholdsRepository,
    HouseholdGuard,
    RolesGuard,
  ],
  exports: [ShoppingListsRepository, ShoppingListItemsRepository],
})
export class GroceriesModule {}
