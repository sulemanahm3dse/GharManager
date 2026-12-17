import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import { type DateOnly, ErrorCodes } from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { ClockService } from '../../../common/clock/clock.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { isUniqueViolation } from '../../../common/db/prisma-errors';
import { DomainError } from '../../../common/errors/domain-error';
import { canCreateCustomCategory, firstBlockingBudgetMonth } from '../domain/catalog-policy';
import { toCategoryDto } from '../mappers/catalog.mapper';
import {
  type CategoryUpdateData,
  ExpenseCategoriesRepository,
} from '../repositories/expense-categories.repository';

function nameTaken() {
  return DomainError.conflict(ErrorCodes.NAME_TAKEN, 'A category with this name already exists');
}

@Injectable()
export class CategoriesService {
  constructor(
    private readonly categories: ExpenseCategoriesRepository,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  async list(ctx: HouseholdContext, includeArchived = false) {
    const rows = await this.categories.list(ctx.householdId, includeArchived);
    return { data: rows.map(toCategoryDto) };
  }

  async create(ctx: HouseholdContext, body: { name: string; color?: string; icon?: string }) {
    if (ctx.role === 'MEMBER') throw DomainError.forbidden();

    if (await this.categories.findActiveByName(ctx.householdId, body.name)) {
      throw nameTaken();
    }
    const customCount = await this.categories.countCustomActive(ctx.householdId);
    if (!canCreateCustomCategory(customCount)) {
      throw DomainError.conflict(
        ErrorCodes.CATEGORY_LIMIT_REACHED,
        'Custom category limit reached',
      );
    }

    const id = uuidv7();
    try {
      const sortOrder = await this.categories.nextSortOrder(ctx.householdId);
      const created = await this.categories.create({
        id,
        householdId: ctx.householdId,
        name: body.name,
        color: body.color,
        icon: body.icon,
        sortOrder,
      });
      await this.audit.record({
        householdId: ctx.householdId,
        actorUserId: ctx.userId,
        action: 'CATEGORY_CREATED',
        entityType: 'expense_category',
        entityId: id,
        after: { name: body.name, color: body.color ?? null, icon: body.icon ?? null },
      });
      return toCategoryDto(created);
    } catch (err) {
      if (isUniqueViolation(err)) throw nameTaken();
      throw err;
    }
  }

  async update(
    ctx: HouseholdContext,
    categoryId: string,
    body: {
      name?: string;
      color?: string | null;
      icon?: string | null;
      sortOrder?: number;
      isActive?: boolean;
    },
  ) {
    if (ctx.role === 'MEMBER') throw DomainError.forbidden();

    const existing = await this.categories.findById(ctx.householdId, categoryId);
    if (!existing) throw DomainError.notFound();
    if (existing.archivedAt) {
      throw DomainError.conflict(ErrorCodes.INVALID_STATE, 'Category is archived');
    }

    if (
      body.name !== undefined &&
      body.name.toLowerCase() !== existing.name.toLowerCase() &&
      (await this.categories.findActiveByName(ctx.householdId, body.name, categoryId))
    ) {
      throw nameTaken();
    }

    const data: CategoryUpdateData = {
      name: body.name,
      color: body.color,
      icon: body.icon,
      sortOrder: body.sortOrder,
      isActive: body.isActive,
    };

    try {
      const updated = await this.categories.update(categoryId, data);
      await this.audit.record({
        householdId: ctx.householdId,
        actorUserId: ctx.userId,
        action: 'CATEGORY_UPDATED',
        entityType: 'expense_category',
        entityId: categoryId,
        before: {
          name: existing.name,
          color: existing.color,
          icon: existing.icon,
          sortOrder: existing.sortOrder,
          isActive: existing.isActive,
        },
        after: body,
      });
      return toCategoryDto(updated);
    } catch (err) {
      if (isUniqueViolation(err)) throw nameTaken();
      throw err;
    }
  }

  async archive(ctx: HouseholdContext, categoryId: string) {
    if (ctx.role === 'MEMBER') throw DomainError.forbidden();

    const existing = await this.categories.findById(ctx.householdId, categoryId);
    if (!existing) throw DomainError.notFound();
    if (existing.archivedAt) return toCategoryDto(existing);

    const refs = await this.categories.countBlockingReferences(
      ctx.householdId,
      categoryId,
      firstBlockingBudgetMonth(ctx.today as DateOnly),
    );
    if (refs.recurringRules > 0 || refs.budgetCategories > 0) {
      throw DomainError.conflict(ErrorCodes.CATEGORY_IN_USE, 'Category is in use', refs);
    }

    const updated = await this.categories.update(categoryId, {
      archivedAt: this.clock.now(),
      isActive: false,
    });
    await this.audit.record({
      householdId: ctx.householdId,
      actorUserId: ctx.userId,
      action: 'CATEGORY_ARCHIVED',
      entityType: 'expense_category',
      entityId: categoryId,
    });
    return toCategoryDto(updated);
  }
}
