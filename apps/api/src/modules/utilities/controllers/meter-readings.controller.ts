import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type CreateMeterReadingInput,
  CreateMeterReadingSchema,
  type MeterReadingListQuery,
  MeterReadingListQuerySchema,
  type UpdateMeterReadingInput,
  UpdateMeterReadingSchema,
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
import { MeterReadingsService } from '../services/meter-readings.service';

@Controller('households/:householdId/meter-readings')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class MeterReadingsController {
  constructor(private readonly readings: MeterReadingsService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  list(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(MeterReadingListQuerySchema)) query: unknown,
  ) {
    return this.readings.list(ctx, query as MeterReadingListQuery);
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  create(
    @CurrentHousehold() ctx: HouseholdContext,
    @Body(new ZodValidationPipe(CreateMeterReadingSchema)) body: unknown,
  ) {
    return this.readings.create(ctx, body as CreateMeterReadingInput);
  }

  @Patch(':readingId')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  update(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('readingId', UuidParamPipe) readingId: string,
    @Body(new ZodValidationPipe(UpdateMeterReadingSchema)) body: unknown,
  ) {
    return this.readings.update(ctx, readingId, body as UpdateMeterReadingInput);
  }

  @Delete(':readingId')
  @HttpCode(204)
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  async remove(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('readingId', UuidParamPipe) readingId: string,
  ) {
    await this.readings.remove(ctx, readingId);
  }
}
