import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import {
  type CreateUtilityProviderInput,
  CreateUtilityProviderSchema,
  type UtilityProviderListQuery,
  UtilityProviderListQuerySchema,
} from '@gharmanager/shared';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import { type HouseholdContext } from '../../../common/context/household-context';
import { CurrentHousehold } from '../../../common/decorators/current-context.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { HouseholdGuard } from '../../../common/guards/household.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { UtilityProvidersService } from '../services/utility-providers.service';

@Controller('households/:householdId/utility-providers')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class UtilityProvidersController {
  constructor(private readonly providers: UtilityProvidersService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  list(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(UtilityProviderListQuerySchema)) query: unknown,
  ) {
    return this.providers.list(ctx, query as UtilityProviderListQuery);
  }

  @Post()
  @Roles('OWNER', 'ADMIN')
  create(
    @CurrentHousehold() ctx: HouseholdContext,
    @Body(new ZodValidationPipe(CreateUtilityProviderSchema)) body: unknown,
  ) {
    return this.providers.create(ctx, body as CreateUtilityProviderInput);
  }
}
