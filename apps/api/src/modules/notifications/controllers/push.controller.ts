import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { type Response } from 'express';
import { PushSubscriptionSchema, type PushSubscriptionInput } from '@gharmanager/shared';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import { CurrentUser } from '../../../common/decorators/current-context.decorator';
import { type AuthUser } from '../../../common/context/household-context';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { UuidParamPipe } from '../../../common/pipes/uuid-param.pipe';
import { PushService } from '../services/push.service';

@Controller()
@UseGuards(JwtAuthGuard, CsrfGuard)
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get('push/public-key')
  publicKey() {
    return this.push.publicKey();
  }

  @Post('push-subscriptions')
  async register(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(PushSubscriptionSchema)) body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.push.register(user.id, body as PushSubscriptionInput);
    res.status(201);
    return result;
  }

  @Delete('push-subscriptions/:id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id', UuidParamPipe) id: string) {
    return this.push.remove(user.id, id);
  }
}
