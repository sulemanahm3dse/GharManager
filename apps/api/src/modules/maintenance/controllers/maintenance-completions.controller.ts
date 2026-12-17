import { Body, Controller, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import {
  type VoidMaintenanceCompletionInput,
  VoidMaintenanceCompletionSchema,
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

@Controller('households/:householdId/maintenance-completions')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class MaintenanceCompletionsController {
  constructor(private readonly tasks: MaintenanceTasksService) {}

  @Post(':completionId/void')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN')
  void(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('completionId', UuidParamPipe) completionId: string,
    @Body(new ZodValidationPipe(VoidMaintenanceCompletionSchema)) body: unknown,
  ) {
    return this.tasks.voidCompletion(
      ctx,
      completionId,
      body as VoidMaintenanceCompletionInput,
    );
  }
}
