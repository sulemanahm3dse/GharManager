import { Module } from '@nestjs/common';
import { HouseholdGuard } from '../../common/guards/household.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { BudgetsModule } from '../budgets/budgets.module';
import { SuggestionsController } from './controllers/suggestions.controller';
import { SuggestionsService } from './services/suggestions.service';

@Module({
  imports: [AuthModule, BudgetsModule],
  controllers: [SuggestionsController],
  providers: [SuggestionsService, HouseholdGuard, RolesGuard],
})
export class SuggestionsModule {}
