import {
  Body,
  Controller,
  Get,
  Headers,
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
  type CompleteMaintenanceTaskInput,
  CompleteMaintenanceTaskSchema,
  type CreateMaintenanceTaskInput,
  CreateMaintenanceTaskSchema,
  type MaintenanceTaskListQuery,
  MaintenanceTaskListQuerySchema,
  type UpdateMaintenanceTaskInput,
  UpdateMaintenanceTaskSchema,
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
import { MaintenanceTasksService } from '../services/maintenance-tasks.service';

@Controller('households/:householdId/maintenance-tasks')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class MaintenanceTasksController {
  constructor(private readonly tasks: MaintenanceTasksService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  list(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(MaintenanceTaskListQuerySchema)) query: unknown,
  ) {
    return this.tasks.list(ctx, query as MaintenanceTaskListQuery);
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  async create(
    @CurrentHousehold() ctx: HouseholdContext,
    @Body(new ZodValidationPipe(CreateMaintenanceTaskSchema)) body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.tasks.create(ctx, body as CreateMaintenanceTaskInput);
    res.status(201);
    return result;
  }

  @Get(':taskId')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  get(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('taskId', UuidParamPipe) taskId: string,
  ) {
    return this.tasks.get(ctx, taskId);
  }

  @Patch(':taskId')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  update(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('taskId', UuidParamPipe) taskId: string,
    @Body(new ZodValidationPipe(UpdateMaintenanceTaskSchema)) body: unknown,
  ) {
    return this.tasks.update(ctx, taskId, body as UpdateMaintenanceTaskInput);
  }

  @Post(':taskId/cancel')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  cancel(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('taskId', UuidParamPipe) taskId: string,
  ) {
    return this.tasks.cancel(ctx, taskId);
  }

  @Post(':taskId/complete')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  async complete(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('taskId', UuidParamPipe) taskId: string,
    @Body(new ZodValidationPipe(CompleteMaintenanceTaskSchema)) body: unknown,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.tasks.complete(
      ctx,
      taskId,
      body as CompleteMaintenanceTaskInput,
      idempotencyKey,
    );
    res.status(201);
    if (result.replayed) res.setHeader('Idempotent-Replay', 'true');
    return result.body;
  }
}
