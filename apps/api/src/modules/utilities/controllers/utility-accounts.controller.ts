import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import {
  type CreateUtilityAccountInput,
  CreateUtilityAccountSchema,
  type UpdateUtilityAccountInput,
  UpdateUtilityAccountSchema,
  type UtilityAccountAnalysisQuery,
  UtilityAccountAnalysisQuerySchema,
  type UtilityAccountListQuery,
  UtilityAccountListQuerySchema,
} from '@gharmanager/shared';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import { type HouseholdContext } from '../../../common/context/household-context';
import { CurrentHousehold } from '../../../common/decorators/current-context.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { HouseholdGuard } from '../../../common/guards/household.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { UuidParamPipe } from '../../../common/pipes/uuid-param.pipe';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { UtilityAccountsService } from '../services/utility-accounts.service';

@Controller('households/:householdId/utility-accounts')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class UtilityAccountsController {
  constructor(private readonly accounts: UtilityAccountsService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  list(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(UtilityAccountListQuerySchema)) query: unknown,
  ) {
    return this.accounts.list(ctx, query as UtilityAccountListQuery);
  }

  @Post()
  @Roles('OWNER', 'ADMIN')
  create(
    @CurrentHousehold() ctx: HouseholdContext,
    @Body(new ZodValidationPipe(CreateUtilityAccountSchema)) body: unknown,
  ) {
    return this.accounts.create(ctx, body as CreateUtilityAccountInput);
  }

  @Get(':accountId')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  get(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('accountId', UuidParamPipe) accountId: string,
  ) {
    return this.accounts.get(ctx, accountId);
  }

  @Patch(':accountId')
  @Roles('OWNER', 'ADMIN')
  update(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('accountId', UuidParamPipe) accountId: string,
    @Body(new ZodValidationPipe(UpdateUtilityAccountSchema)) body: unknown,
  ) {
    return this.accounts.update(ctx, accountId, body as UpdateUtilityAccountInput);
  }

  @Post(':accountId/archive')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN')
  archive(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('accountId', UuidParamPipe) accountId: string,
  ) {
    return this.accounts.archive(ctx, accountId);
  }

  @Get(':accountId/analysis')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  analysis(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('accountId', UuidParamPipe) accountId: string,
    @Query(new ZodValidationPipe(UtilityAccountAnalysisQuerySchema)) query: unknown,
  ) {
    return this.accounts.analysis(ctx, accountId, (query as UtilityAccountAnalysisQuery).months);
  }
}
