import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { type Request } from 'express';
import { ErrorCodes } from '@gharmanager/shared';
import { ACCESS_COOKIE } from '../auth/cookies';
import { JwtTokenService } from '../auth/jwt.service';
import { DomainError } from '../errors/domain-error';
import { PrismaService } from '../db/prisma.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtTokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<
      Request & { user?: { id: string; email: string }; sessionId?: string }
    >();
    const token = req.cookies?.[ACCESS_COOKIE] as string | undefined;
    if (!token) {
      throw new DomainError(ErrorCodes.UNAUTHORIZED, 'Unauthorized', 401);
    }

    let payload: { sub: string; sid: string };
    try {
      payload = this.jwt.verifyAccess(token);
    } catch {
      throw new DomainError(ErrorCodes.UNAUTHORIZED, 'Unauthorized', 401);
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sid },
    });
    if (!session || session.revokedAt || session.userId !== payload.sub) {
      throw new DomainError(ErrorCodes.UNAUTHORIZED, 'Unauthorized', 401);
    }
    if (session.expiresAt < new Date() || session.absoluteExpiresAt < new Date()) {
      throw new DomainError(ErrorCodes.UNAUTHORIZED, 'Unauthorized', 401);
    }

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || user.status === 'DELETED') {
      throw new DomainError(ErrorCodes.UNAUTHORIZED, 'Unauthorized', 401);
    }

    req.user = { id: user.id, email: user.email };
    req.sessionId = session.id;
    return true;
  }
}
