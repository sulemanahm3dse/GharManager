import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type Request } from 'express';
import { ClockService } from '../clock/clock.service';
import { type AuthUser, type HouseholdContext } from '../context/household-context';
import { ALLOW_DELETED_HOUSEHOLD_KEY } from '../decorators/allow-deleted-household.decorator';
import { PrismaService } from '../db/prisma.service';
import { DomainError } from '../errors/domain-error';

@Injectable()
export class HouseholdGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<
      Request & { user?: AuthUser; household?: HouseholdContext }
    >();
    const user = req.user;
    if (!user) throw DomainError.unauthorized();

    const householdId =
      (req.params.householdId as string | undefined) ??
      (req.params.id as string | undefined);
    if (!householdId) {
      throw DomainError.notFound('Household not found');
    }

    const allowDeleted = this.reflector.getAllAndOverride<boolean>(
      ALLOW_DELETED_HOUSEHOLD_KEY,
      [context.getHandler(), context.getClass()],
    );

    const membership = await this.prisma.householdMember.findFirst({
      where: {
        householdId,
        userId: user.id,
        status: 'ACTIVE',
        ...(allowDeleted ? {} : { household: { deletedAt: null } }),
      },
      include: { household: true },
    });

    if (!membership) {
      throw DomainError.notFound('Household not found');
    }

    if (
      allowDeleted &&
      membership.household.deletedAt &&
      membership.household.purgeAfter &&
      membership.household.purgeAfter < new Date()
    ) {
      throw DomainError.notFound('Household not found');
    }

    req.household = {
      userId: user.id,
      memberId: membership.id,
      householdId: membership.householdId,
      role: membership.role,
      today: this.clock.today(membership.household.timezone),
    };
    return true;
  }
}
