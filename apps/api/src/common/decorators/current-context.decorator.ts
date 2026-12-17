import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { type AuthUser, type HouseholdContext } from '../context/household-context';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser | undefined => {
    const request = ctx.switchToHttp().getRequest<{ user?: AuthUser }>();
    return request.user;
  },
);

export const CurrentHousehold = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): HouseholdContext | undefined => {
    const request = ctx.switchToHttp().getRequest<{ household?: HouseholdContext }>();
    return request.household;
  },
);
