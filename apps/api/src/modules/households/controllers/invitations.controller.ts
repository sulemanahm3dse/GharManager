import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AcceptInvitationSchema } from '@gharmanager/shared';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import { CurrentUser } from '../../../common/decorators/current-context.decorator';
import { type AuthUser } from '../../../common/context/household-context';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { HouseholdsService } from '../services/households.service';

@Controller('invitations')
@UseGuards(CsrfGuard)
export class InvitationsController {
  constructor(private readonly households: HouseholdsService) {}

  @Get('preview')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  preview(@Query('token') token: string) {
    return this.households.previewInvitation(token ?? '');
  }

  @Post('accept')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  accept(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(AcceptInvitationSchema)) body: unknown,
  ) {
    const parsed = body as { token: string };
    return this.households.acceptInvitation(user.id, parsed.token);
  }
}
