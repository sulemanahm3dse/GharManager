import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { HouseholdGuard } from '../../common/guards/household.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { HouseholdsController } from './controllers/households.controller';
import { InvitationsController } from './controllers/invitations.controller';
import { HouseholdsRepository } from './repositories/households.repository';
import { InvitationsRepository } from './repositories/invitations.repository';
import { HouseholdPurgeStubService } from './services/household-purge.stub';
import { HouseholdsService } from './services/households.service';

@Module({
  imports: [AuthModule, CatalogModule],
  controllers: [HouseholdsController, InvitationsController],
  providers: [
    HouseholdsService,
    HouseholdPurgeStubService,
    HouseholdsRepository,
    InvitationsRepository,
    HouseholdGuard,
    RolesGuard,
  ],
  exports: [HouseholdsService],
})
export class HouseholdsModule {}
