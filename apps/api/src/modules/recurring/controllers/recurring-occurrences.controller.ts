import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { type Response } from 'express';
import {
  type ConfirmOccurrenceInput,
  ConfirmOccurrenceSchema,
  OccurrenceListQuerySchema,
  type UnconfirmOccurrenceInput,
  UnconfirmOccurrenceSchema,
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
import { type OccurrenceFilters } from '../repositories/recurring-occurrences.repository';
import { RecurringOccurrencesService } from '../services/recurring-occurrences.service';

@Controller('households/:householdId/recurring-occurrences')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class RecurringOccurrencesController {
  constructor(private readonly occurrences: RecurringOccurrencesService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  list(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(OccurrenceListQuerySchema)) query: unknown,
  ) {
    return this.occurrences.list(ctx, query as OccurrenceFilters);
  }

  @Post(':occurrenceId/confirm')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  async confirm(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('occurrenceId', UuidParamPipe) occurrenceId: string,
    @Body(new ZodValidationPipe(ConfirmOccurrenceSchema)) body: unknown,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.occurrences.confirm(
      ctx,
      occurrenceId,
      body as ConfirmOccurrenceInput,
      idempotencyKey,
    );
    res.status(200);
    if (result.replayed) res.setHeader('Idempotent-Replay', 'true');
    return result.body;
  }

  @Post(':occurrenceId/skip')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  skip(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('occurrenceId', UuidParamPipe) occurrenceId: string,
  ) {
    return this.occurrences.skip(ctx, occurrenceId);
  }

  @Post(':occurrenceId/unconfirm')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN')
  unconfirm(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('occurrenceId', UuidParamPipe) occurrenceId: string,
    @Body(new ZodValidationPipe(UnconfirmOccurrenceSchema)) body: unknown,
  ) {
    return this.occurrences.unconfirm(
      ctx,
      occurrenceId,
      (body as UnconfirmOccurrenceInput).reason,
    );
  }
}
