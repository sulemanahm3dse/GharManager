import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  type GrocerySummaryQuery,
  GrocerySummaryQuerySchema,
} from '@gharmanager/shared';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import { type HouseholdContext } from '../../../common/context/household-context';
import { CurrentHousehold } from '../../../common/decorators/current-context.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { HouseholdGuard } from '../../../common/guards/household.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { GroceriesService } from '../services/groceries.service';

@Controller('households/:householdId/groceries')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class GroceriesController {
  constructor(private readonly groceries: GroceriesService) {}

  @Get('frequent-items')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  frequentItems(@CurrentHousehold() ctx: HouseholdContext) {
    return this.groceries.frequentItems(ctx);
  }

  @Get('summary')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  summary(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(GrocerySummaryQuerySchema)) query: unknown,
  ) {
    return this.groceries.summary(ctx, query as GrocerySummaryQuery);
  }
}
