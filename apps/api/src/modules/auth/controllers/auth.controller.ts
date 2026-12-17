import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { type Request, type Response } from 'express';
import {
  LoginBodySchema,
  PasswordResetConfirmSchema,
  PasswordResetRequestSchema,
  RegisterBodySchema,
  VerifyEmailConfirmSchema,
} from '@gharmanager/shared';
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from '../../../common/auth/cookies';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import { CurrentUser } from '../../../common/decorators/current-context.decorator';
import { type AuthUser } from '../../../common/context/household-context';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { sha256 } from '../../../common/crypto/hash';
import { AuthService } from '../services/auth.service';

@Controller('auth')
@UseGuards(CsrfGuard)
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  async register(
    @Body(new ZodValidationPipe(RegisterBodySchema)) body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = body as ReturnType<typeof RegisterBodySchema.parse>;
    const result = await this.auth.register(parsed, {
      userAgent: req.header('user-agent') ?? undefined,
      ipHash: req.ip ? sha256(req.ip) : undefined,
    });
    setAuthCookies(res, result.accessToken, result.refreshToken);
    res.status(201);
    return { user: result.user, households: result.households };
  }

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 900_000 } })
  async login(
    @Body(new ZodValidationPipe(LoginBodySchema)) body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = body as ReturnType<typeof LoginBodySchema.parse>;
    const result = await this.auth.login(parsed, {
      userAgent: req.header('user-agent') ?? undefined,
      ipHash: req.ip ? sha256(req.ip) : undefined,
    });
    setAuthCookies(res, result.accessToken, result.refreshToken);
    return { user: result.user, households: result.households };
  }

  @Post('refresh')
  @HttpCode(204)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refresh = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    const result = await this.auth.refresh(refresh);
    setAuthCookies(res, result.accessToken, result.refreshToken);
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(JwtAuthGuard)
  async logout(
    @CurrentUser() user: AuthUser,
    @Req() req: Request & { sessionId?: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    if (req.sessionId) {
      await this.auth.logout(req.sessionId, user.id);
    }
    clearAuthCookies(res);
  }

  @Post('logout-all')
  @HttpCode(204)
  @UseGuards(JwtAuthGuard)
  async logoutAll(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.logoutAll(user.id);
    clearAuthCookies(res);
  }

  @Post('password-reset/request')
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  async passwordResetRequest(
    @Body(new ZodValidationPipe(PasswordResetRequestSchema)) body: unknown,
  ) {
    const parsed = body as ReturnType<typeof PasswordResetRequestSchema.parse>;
    await this.auth.requestPasswordReset(parsed.email);
    return { ok: true };
  }

  @Post('password-reset/confirm')
  @HttpCode(200)
  async passwordResetConfirm(
    @Body(new ZodValidationPipe(PasswordResetConfirmSchema)) body: unknown,
  ) {
    const parsed = body as ReturnType<typeof PasswordResetConfirmSchema.parse>;
    await this.auth.confirmPasswordReset(parsed.token, parsed.newPassword);
    return { ok: true };
  }

  @Post('verify-email/request')
  @HttpCode(202)
  @UseGuards(JwtAuthGuard)
  async verifyEmailRequest(@CurrentUser() user: AuthUser) {
    await this.auth.requestEmailVerify(user.id);
    return { ok: true };
  }

  @Post('verify-email/confirm')
  @HttpCode(200)
  async verifyEmailConfirm(
    @Body(new ZodValidationPipe(VerifyEmailConfirmSchema)) body: unknown,
  ) {
    const parsed = body as ReturnType<typeof VerifyEmailConfirmSchema.parse>;
    await this.auth.confirmEmailVerify(parsed.token);
    return { ok: true };
  }
}
