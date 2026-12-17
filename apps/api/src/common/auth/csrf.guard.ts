import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { type Request } from 'express';
import { AppConfigService } from '../../config/app-config.service';
import { DomainError } from '../errors/domain-error';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly config: AppConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE.has(req.method.toUpperCase())) return true;

    const header = req.header('x-requested-with');
    if (header !== 'gharmanager') {
      throw DomainError.forbidden('Missing CSRF header');
    }

    const origin = req.header('origin');
    if (origin && origin !== this.config.webOrigin) {
      throw DomainError.forbidden('Origin mismatch');
    }

    return true;
  }
}
