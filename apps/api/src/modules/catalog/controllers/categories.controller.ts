import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CategoryListQuerySchema,
  CreateCategorySchema,
  UpdateCategorySchema,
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
import { CategoriesService } from '../services/categories.service';

@Controller('households/:householdId/expense-categories')
@UseGuards(JwtAuthGuard, CsrfGuard, HouseholdGuard, RolesGuard)
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MEMBER')
  list(
    @CurrentHousehold() ctx: HouseholdContext,
    @Query(new ZodValidationPipe(CategoryListQuerySchema)) query: unknown,
  ) {
    const parsed = query as { includeArchived?: boolean };
    return this.categories.list(ctx, parsed.includeArchived ?? false);
  }

  @Post()
  @Roles('OWNER', 'ADMIN')
  create(
    @CurrentHousehold() ctx: HouseholdContext,
    @Body(new ZodValidationPipe(CreateCategorySchema)) body: unknown,
  ) {
    return this.categories.create(ctx, body as { name: string; color?: string; icon?: string });
  }

  @Patch(':categoryId')
  @Roles('OWNER', 'ADMIN')
  update(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('categoryId', UuidParamPipe) categoryId: string,
    @Body(new ZodValidationPipe(UpdateCategorySchema)) body: unknown,
  ) {
    return this.categories.update(
      ctx,
      categoryId,
      body as {
        name?: string;
        color?: string | null;
        icon?: string | null;
        sortOrder?: number;
        isActive?: boolean;
      },
    );
  }

  @Post(':categoryId/archive')
  @HttpCode(200)
  @Roles('OWNER', 'ADMIN')
  archive(
    @CurrentHousehold() ctx: HouseholdContext,
    @Param('categoryId', UuidParamPipe) categoryId: string,
  ) {
    return this.categories.archive(ctx, categoryId);
  }
}
