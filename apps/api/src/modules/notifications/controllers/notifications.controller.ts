import {
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  NotificationHouseholdQuerySchema,
  NotificationListQuerySchema,
  type NotificationHouseholdQuery,
  type NotificationListQuery,
} from '@gharmanager/shared';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import { CurrentUser } from '../../../common/decorators/current-context.decorator';
import { type AuthUser } from '../../../common/context/household-context';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { UuidParamPipe } from '../../../common/pipes/uuid-param.pipe';
import { NotificationsService } from '../services/notifications.service';

@Controller('notifications')
@UseGuards(JwtAuthGuard, CsrfGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(NotificationListQuerySchema)) query: unknown,
  ) {
    return this.notifications.list(user.id, query as NotificationListQuery);
  }

  @Get('unread-count')
  unreadCount(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(NotificationHouseholdQuerySchema)) query: unknown,
  ) {
    const q = query as NotificationHouseholdQuery;
    return this.notifications.unreadCount(user.id, q.householdId);
  }

  @Post('read-all')
  @HttpCode(204)
  markAllRead(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(NotificationHouseholdQuerySchema)) query: unknown,
  ) {
    const q = query as NotificationHouseholdQuery;
    return this.notifications.markAllRead(user.id, q.householdId);
  }

  @Post(':id/read')
  @HttpCode(204)
  markRead(@CurrentUser() user: AuthUser, @Param('id', UuidParamPipe) id: string) {
    return this.notifications.markRead(user.id, id);
  }
}
