import { Controller, Get, UseGuards } from '@nestjs/common';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import { type HouseholdContext } from '../../../common/context/household-context';
import { CurrentHousehold } from '../../../common/decorators/current-context.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { HouseholdGuard } from '../../../common/guards/household.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { SuggestionsService } from '../services/suggestions.service';

@Controller('households/:householdId/suggestions')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class SuggestionsController {
  constructor(private readonly suggestions: SuggestionsService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  list(@CurrentHousehold() ctx: HouseholdContext) {
    return this.suggestions.list(ctx);
  }
}
