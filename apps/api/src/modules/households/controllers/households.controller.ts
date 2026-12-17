import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { type Response } from 'express';
import {
  CreateHouseholdSchema,
  CreateInvitationSchema,
  DeleteHouseholdSchema,
  TransferOwnershipSchema,
  UpdateHouseholdSchema,
  UpdateMemberSchema,
  type DeleteHouseholdInput,
} from '@gharmanager/shared';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import {
  CurrentHousehold,
  CurrentUser,
} from '../../../common/decorators/current-context.decorator';
import { AllowDeletedHousehold } from '../../../common/decorators/allow-deleted-household.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import {
  type AuthUser,
  type HouseholdContext,
} from '../../../common/context/household-context';
import { HouseholdGuard } from '../../../common/guards/household.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { HouseholdsService } from '../services/households.service';

@Controller('households')
@UseGuards(JwtAuthGuard, CsrfGuard)
export class HouseholdsController {
  constructor(private readonly households: HouseholdsService) {}

  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(CreateHouseholdSchema)) body: unknown,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = body as { name: string };
    const result = await this.households.create(user.id, parsed.name, idempotencyKey);
    res.status(201);
    return result;
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.households.listForUser(user.id);
  }

  @Get(':householdId')
  @UseGuards(HouseholdGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  get(@CurrentHousehold() ctx: HouseholdContext) {
    return this.households.get(ctx);
  }

  @Patch(':householdId')
  @UseGuards(HouseholdGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN')
  update(
    @CurrentHousehold() ctx: HouseholdContext,
    @Body(new ZodValidationPipe(UpdateHouseholdSchema)) body: unknown,
  ) {
    return this.households.update(
      ctx,
      body as { name?: string; autoCopyBudget?: boolean },
    );
  }

  @Delete(':householdId')
  @HttpCode(202)
  @UseGuards(HouseholdGuard, RolesGuard)
  @Roles('OWNER')
  scheduleDeletion(
    @CurrentHousehold() ctx: HouseholdContext,
    @Body(new ZodValidationPipe(DeleteHouseholdSchema)) body: unknown,
  ) {
    return this.households.scheduleDeletion(ctx, body as DeleteHouseholdInput);
  }

  @Post(':householdId/restore')
  @AllowDeletedHousehold()
  @UseGuards(HouseholdGuard, RolesGuard)
  @Roles('OWNER')
  restore(@CurrentHousehold() ctx: HouseholdContext) {
    return this.households.restore(ctx);
  }

  @Post(':householdId/transfer-ownership')
  @UseGuards(HouseholdGuard, RolesGuard)
  @Roles('OWNER')
  transfer(
    @CurrentHousehold() ctx: HouseholdContext,
    @Body(new ZodValidationPipe(TransferOwnershipSchema)) body: unknown,
  ) {
    const parsed = body as { targetMemberId: string; password: string };
    return this.households.transferOwnership(ctx, parsed.targetMemberId, parsed.password);
  }

  @Get(':householdId/members')
  @UseGuards(HouseholdGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  members(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query('status') status?: string,
  ) {
    const s = status === 'all' ? 'all' : 'ACTIVE';
    return this.households.listMembers(ctx, s);
  }

  @Patch(':householdId/members/:memberId')
  @UseGuards(HouseholdGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  updateMember(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('memberId') memberId: string,
    @Body(new ZodValidationPipe(UpdateMemberSchema)) body: unknown,
  ) {
    return this.households.updateMember(
      ctx,
      memberId,
      body as { role?: 'ADMIN' | 'MEMBER'; displayName?: string },
    );
  }

  @Delete(':householdId/members/:memberId')
  @HttpCode(204)
  @UseGuards(HouseholdGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN')
  removeMember(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('memberId') memberId: string,
  ) {
    return this.households.removeMember(ctx, memberId);
  }

  @Post(':householdId/members/me/leave')
  @HttpCode(204)
  @UseGuards(HouseholdGuard, RolesGuard)
  @Roles('ADMIN', 'MEMBER')
  leave(@CurrentHousehold() ctx: HouseholdContext) {
    return this.households.leave(ctx);
  }

  @Post(':householdId/invitations')
  @UseGuards(HouseholdGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN')
  async createInvitation(
    @CurrentHousehold() ctx: HouseholdContext,
    @Body(new ZodValidationPipe(CreateInvitationSchema)) body: unknown,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.households.createInvitation(
      ctx,
      body as { role: 'ADMIN' | 'MEMBER'; email?: string; maxUses?: number },
      idempotencyKey,
    );
    res.status(201);
    return result;
  }

  @Get(':householdId/invitations')
  @UseGuards(HouseholdGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN')
  listInvitations(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query('status') status?: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED',
  ) {
    return this.households.listInvitations(ctx, status);
  }

  @Delete(':householdId/invitations/:invitationId')
  @HttpCode(204)
  @UseGuards(HouseholdGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN')
  revokeInvitation(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('invitationId') invitationId: string,
  ) {
    return this.households.revokeInvitation(ctx, invitationId);
  }
}
