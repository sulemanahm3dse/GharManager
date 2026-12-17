import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type MemberRole } from '@gharmanager/shared';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { DomainError } from '../errors/domain-error';
import { type HouseholdContext } from '../context/household-context';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<MemberRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ household?: HouseholdContext }>();
    const role = request.household?.role;
    if (!role || !required.includes(role)) {
      throw DomainError.forbidden('Insufficient role');
    }
    return true;
  }
}
