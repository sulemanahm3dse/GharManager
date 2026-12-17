import { Controller, Get, UseGuards } from '@nestjs/common';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { HouseholdGuard } from '../../../common/guards/household.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { MaintenanceTasksService } from '../services/maintenance-tasks.service';

@Controller('households/:householdId/maintenance')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class MaintenanceController {
  constructor(private readonly tasks: MaintenanceTasksService) {}

  @Get('suggestions')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  suggestions() {
    return this.tasks.suggestions();
  }
}
