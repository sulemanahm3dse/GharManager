import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { type Response } from 'express';
import {
  type CreateReminderInput,
  CreateReminderSchema,
  type ReminderListQuery,
  ReminderListQuerySchema,
  type UpdateReminderInput,
  UpdateReminderSchema,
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
import { RemindersService } from '../services/reminders.service';

@Controller('households/:householdId/reminders')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class RemindersController {
  constructor(private readonly reminders: RemindersService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  list(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(ReminderListQuerySchema)) query: unknown,
  ) {
    return this.reminders.list(ctx, query as ReminderListQuery);
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  async create(
    @CurrentHousehold() ctx: HouseholdContext,
    @Body(new ZodValidationPipe(CreateReminderSchema)) body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.reminders.create(ctx, body as CreateReminderInput);
    res.status(201);
    return result;
  }

  @Get(':reminderId')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  get(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('reminderId', UuidParamPipe) reminderId: string,
  ) {
    return this.reminders.get(ctx, reminderId);
  }

  @Patch(':reminderId')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  update(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('reminderId', UuidParamPipe) reminderId: string,
    @Body(new ZodValidationPipe(UpdateReminderSchema)) body: unknown,
  ) {
    return this.reminders.update(ctx, reminderId, body as UpdateReminderInput);
  }

  @Post(':reminderId/cancel')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  cancel(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('reminderId', UuidParamPipe) reminderId: string,
  ) {
    return this.reminders.cancel(ctx, reminderId);
  }
}
