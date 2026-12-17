import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import {
  UpdateNotificationPreferenceSchema,
  type UpdateNotificationPreferenceInput,
} from '@gharmanager/shared';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import { CurrentUser } from '../../../common/decorators/current-context.decorator';
import { type AuthUser } from '../../../common/context/household-context';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { UuidParamPipe } from '../../../common/pipes/uuid-param.pipe';
import { NotificationPreferencesService } from '../services/notification-preferences.service';

@Controller('users/me/notification-preferences')
@UseGuards(JwtAuthGuard, CsrfGuard)
export class NotificationPreferencesController {
  constructor(private readonly prefs: NotificationPreferencesService) {}

  @Get(':householdId')
  get(
    @CurrentUser() user: AuthUser,
    @Param('householdId', UuidParamPipe) householdId: string,
  ) {
    return this.prefs.get(user.id, householdId);
  }

  @Patch(':householdId')
  update(
    @CurrentUser() user: AuthUser,
    @Param('householdId', UuidParamPipe) householdId: string,
    @Body(new ZodValidationPipe(UpdateNotificationPreferenceSchema)) body: unknown,
  ) {
    return this.prefs.update(
      user.id,
      householdId,
      body as UpdateNotificationPreferenceInput,
    );
  }
}
