import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ChangePasswordSchema,
  DeleteAccountSchema,
  UpdateProfileSchema,
  type DeleteAccountInput,
} from '@gharmanager/shared';
import { type Request } from 'express';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import { CurrentUser } from '../../../common/decorators/current-context.decorator';
import { type AuthUser } from '../../../common/context/household-context';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { UsersService } from '../services/users.service';

@Controller('users')
@UseGuards(JwtAuthGuard, CsrfGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  me(@CurrentUser() user: AuthUser, @Req() req: Request & { sessionId?: string }) {
    return this.users.me(user.id, req.sessionId);
  }

  @Patch('me')
  updateMe(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(UpdateProfileSchema)) body: unknown,
  ) {
    return this.users.updateProfile(
      user.id,
      body as { fullName?: string; phone?: string | null; locale?: string },
    );
  }

  @Post('me/password')
  @HttpCode(204)
  changePassword(
    @CurrentUser() user: AuthUser,
    @Req() req: Request & { sessionId?: string },
    @Body(new ZodValidationPipe(ChangePasswordSchema)) body: unknown,
  ) {
    return this.users.changePassword(
      user.id,
      req.sessionId!,
      body as { currentPassword: string; newPassword: string },
    );
  }

  @Get('me/sessions')
  sessions(@CurrentUser() user: AuthUser, @Req() req: Request & { sessionId?: string }) {
    return this.users.listSessions(user.id, req.sessionId);
  }

  @Delete('me/sessions/:sessionId')
  @HttpCode(204)
  revokeSession(
    @CurrentUser() user: AuthUser,
    @Param('sessionId') sessionId: string,
  ) {
    return this.users.revokeSession(user.id, sessionId);
  }

  @Delete('me')
  @HttpCode(202)
  requestDeletion(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(DeleteAccountSchema)) body: unknown,
  ) {
    return this.users.requestDeletion(user.id, body as DeleteAccountInput);
  }

  @Post('me/cancel-deletion')
  cancelDeletion(@CurrentUser() user: AuthUser) {
    return this.users.cancelDeletion(user.id);
  }
}
