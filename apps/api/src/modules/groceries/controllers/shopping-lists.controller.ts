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
  type AddShoppingListItemsInput,
  AddShoppingListItemsSchema,
  type CompleteShoppingListInput,
  CompleteShoppingListSchema,
  type CreateShoppingListInput,
  CreateShoppingListSchema,
  type ReopenShoppingListInput,
  ReopenShoppingListSchema,
  type ShoppingListListQuery,
  ShoppingListListQuerySchema,
  type UpdateShoppingListInput,
  UpdateShoppingListSchema,
  type UpdateShoppingListItemInput,
  UpdateShoppingListItemSchema,
} from '@gharmanager/shared';
import { CsrfGuard } from '../../../common/auth/csrf.guard';
import { type HouseholdContext } from '../../../common/context/household-context';
import { CurrentHousehold } from '../../../common/decorators/current-context.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { HouseholdGuard } from '../../../common/guards/household.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { UuidParamPipe } from '../../../common/pipes/uuid-param.pipe';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { ShoppingListsService } from '../services/shopping-lists.service';

@Controller('households/:householdId/shopping-lists')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class ShoppingListsController {
  constructor(private readonly lists: ShoppingListsService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  list(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(ShoppingListListQuerySchema)) query: unknown,
  ) {
    return this.lists.list(ctx, query as ShoppingListListQuery);
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  async create(
    @CurrentHousehold() ctx: HouseholdContext,
    @Body(new ZodValidationPipe(CreateShoppingListSchema)) body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.lists.create(ctx, body as CreateShoppingListInput);
    res.status(201);
    return result;
  }

  @Get(':listId')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  get(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('listId', UuidParamPipe) listId: string,
  ) {
    return this.lists.get(ctx, listId);
  }

  @Patch(':listId')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  update(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('listId', UuidParamPipe) listId: string,
    @Body(new ZodValidationPipe(UpdateShoppingListSchema)) body: unknown,
  ) {
    return this.lists.update(ctx, listId, body as UpdateShoppingListInput);
  }

  @Delete(':listId')
  @HttpCode(204)
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  async remove(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('listId', UuidParamPipe) listId: string,
  ) {
    await this.lists.remove(ctx, listId);
  }

  @Post(':listId/items')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  addItems(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('listId', UuidParamPipe) listId: string,
    @Body(new ZodValidationPipe(AddShoppingListItemsSchema)) body: unknown,
  ) {
    return this.lists.addItems(ctx, listId, body as AddShoppingListItemsInput);
  }

  @Patch(':listId/items/:itemId')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  updateItem(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('listId', UuidParamPipe) listId: string,
    @Param('itemId', UuidParamPipe) itemId: string,
    @Body(new ZodValidationPipe(UpdateShoppingListItemSchema)) body: unknown,
  ) {
    return this.lists.updateItem(ctx, listId, itemId, body as UpdateShoppingListItemInput);
  }

  @Delete(':listId/items/:itemId')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  removeItem(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('listId', UuidParamPipe) listId: string,
    @Param('itemId', UuidParamPipe) itemId: string,
  ) {
    return this.lists.removeItem(ctx, listId, itemId);
  }

  @Post(':listId/complete')
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  async complete(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('listId', UuidParamPipe) listId: string,
    @Body(new ZodValidationPipe(CompleteShoppingListSchema)) body: unknown,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.lists.complete(
      ctx,
      listId,
      body as CompleteShoppingListInput,
      idempotencyKey,
    );
    res.status(201);
    if (result.replayed) res.setHeader('Idempotent-Replay', 'true');
    return result.body;
  }

  @Post(':listId/reopen')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN')
  reopen(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('listId', UuidParamPipe) listId: string,
    @Body(new ZodValidationPipe(ReopenShoppingListSchema)) body: unknown,
  ) {
    return this.lists.reopen(ctx, listId, body as ReopenShoppingListInput);
  }

  @Post(':listId/archive')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  archive(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('listId', UuidParamPipe) listId: string,
  ) {
    return this.lists.archive(ctx, listId);
  }
}
