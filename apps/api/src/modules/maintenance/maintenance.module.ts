import { Module, forwardRef } from '@nestjs/common';
import { HouseholdGuard } from '../../common/guards/household.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { HouseholdsRepository } from '../households/repositories/households.repository';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReferenceChecksService } from '../recurring/services/reference-checks.service';
import { MaintenanceCompletionsController } from './controllers/maintenance-completions.controller';
import { MaintenanceController } from './controllers/maintenance.controller';
import { MaintenanceTasksController } from './controllers/maintenance-tasks.controller';
import { MaintenanceCompletionsRepository } from './repositories/maintenance-completions.repository';
import { MaintenanceTasksRepository } from './repositories/maintenance-tasks.repository';
import { MaintenanceTasksService } from './services/maintenance-tasks.service';

@Module({
  imports: [AuthModule, CatalogModule, ExpensesModule, forwardRef(() => NotificationsModule)],
  controllers: [
    MaintenanceTasksController,
    MaintenanceCompletionsController,
    MaintenanceController,
  ],
  providers: [
    MaintenanceTasksService,
    MaintenanceTasksRepository,
    MaintenanceCompletionsRepository,
    ReferenceChecksService,
    HouseholdsRepository,
    HouseholdGuard,
    RolesGuard,
  ],
  exports: [MaintenanceTasksRepository, MaintenanceCompletionsRepository],
})
export class MaintenanceModule {}
