import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import {
  type AddShoppingListItemsInput,
  type CompleteShoppingListInput,
  type CreateShoppingListInput,
  ErrorCodes,
  MAX_OPEN_SHOPPING_LISTS,
  MAX_SHOPPING_LIST_ITEMS,
  type ReopenShoppingListInput,
  type ShoppingListListQuery,
  type UpdateShoppingListInput,
  type UpdateShoppingListItemInput,
  normalizeItemName,
  subtractMoney,
} from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { ClockService } from '../../../common/clock/clock.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { isUniqueViolation } from '../../../common/db/prisma-errors';
import { type TxClient, UnitOfWork } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { IdempotencyService } from '../../../common/idempotency/idempotency.service';
import { ExpenseCategoriesRepository } from '../../catalog/repositories/expense-categories.repository';
import {
  MAX_DUPLICATE_CANDIDATES,
  duplicateWindow,
  shouldCheckDuplicates,
} from '../../expenses/domain/duplicate-check';
import { expenseAmountIssue } from '../../expenses/domain/expense-amount';
import { expenseDateIssue } from '../../expenses/domain/expense-date';
import { formatMoney, toExpenseDto, toExpenseSnapshot } from '../../expenses/mappers/expense.mapper';
import { ExpensesRepository } from '../../expenses/repositories/expenses.repository';
import { BudgetAlertService } from '../../notifications/services/budget-alert.service';
import { ReferenceChecksService } from '../../recurring/services/reference-checks.service';
import { plannedForIssue } from '../domain/planned-for';
import { sumPurchasedActuals } from '../domain/totals';
import { toItemDto, toListDetailDto, toListSummaryDto } from '../mappers/grocery.mapper';
import { ShoppingListItemsRepository } from '../repositories/shopping-list-items.repository';
import { ShoppingListsRepository } from '../repositories/shopping-lists.repository';

const COMPLETE_ROUTE = 'POST /households/:id/shopping-lists/:listId/complete';

@Injectable()
export class ShoppingListsService {
  constructor(
    private readonly lists: ShoppingListsRepository,
    private readonly items: ShoppingListItemsRepository,
    private readonly expenses: ExpensesRepository,
    private readonly categories: ExpenseCategoriesRepository,
    private readonly refs: ReferenceChecksService,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly clock: ClockService,
    @Inject(forwardRef(() => BudgetAlertService))
    private readonly budgetAlerts: BudgetAlertService,
  ) {}

  async list(ctx: HouseholdContext, query: ShoppingListListQuery) {
    const rows = await this.lists.list(ctx.householdId, query.status);
    const openCount = await this.lists.countOpen(ctx.householdId);
    return {
      data: rows.map(toListSummaryDto),
      meta: {
        openCount,
        openLimit: MAX_OPEN_SHOPPING_LISTS,
      },
    };
  }

  async get(ctx: HouseholdContext, listId: string) {
    const list = await this.lists.findById(ctx.householdId, listId);
    if (!list) throw DomainError.notFound();
    return toListDetailDto(list);
  }

  async create(ctx: HouseholdContext, body: CreateShoppingListInput) {
    return this.uow.run(async (tx) => {
      const openCount = await this.lists.countOpen(ctx.householdId, tx);
      if (openCount >= MAX_OPEN_SHOPPING_LISTS) {
        throw DomainError.conflict(
          ErrorCodes.LIST_LIMIT_REACHED,
          `Household may have at most ${MAX_OPEN_SHOPPING_LISTS} open lists`,
          { openCount, openLimit: MAX_OPEN_SHOPPING_LISTS },
        );
      }

      if (body.plannedFor) {
        this.assertPlannedFor(body.plannedFor, ctx.today);
      }

      const seedItems = await this.resolveCreateItems(ctx.householdId, body, tx);
      if (seedItems.length > MAX_SHOPPING_LIST_ITEMS) {
        throw new DomainError(ErrorCodes.TOO_MANY_ITEMS, 'Too many items on the list', 422, {
          max: MAX_SHOPPING_LIST_ITEMS,
        });
      }

      const id = uuidv7();
      await this.lists.create(
        {
          id,
          householdId: ctx.householdId,
          name: body.name,
          plannedFor: body.plannedFor ?? null,
          createdByMemberId: ctx.memberId,
        },
        tx,
      );

      if (seedItems.length > 0) {
        await this.items.createMany(
          seedItems.map((item, index) => ({
            id: uuidv7(),
            householdId: ctx.householdId,
            shoppingListId: id,
            name: item.name,
            normalizedName: normalizeItemName(item.name),
            quantity: item.quantity,
            unit: item.unit ?? null,
            estimatedPrice: item.estimatedPrice ?? null,
            sortOrder: index,
          })),
          tx,
        );
      }

      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'SHOPPING_LIST_CREATED',
          entityType: 'shopping_list',
          entityId: id,
          after: { name: body.name, itemCount: seedItems.length },
        },
        tx,
      );

      const created = await this.lists.findById(ctx.householdId, id, tx);
      return toListDetailDto(created!);
    });
  }

  async update(ctx: HouseholdContext, listId: string, body: UpdateShoppingListInput) {
    return this.uow.run(async (tx) => {
      const locked = await this.lists.lockForUpdate(ctx.householdId, listId, tx);
      if (!locked) throw DomainError.notFound();
      if (locked.status !== 'OPEN') {
        throw DomainError.conflict(ErrorCodes.LIST_NOT_OPEN, 'List is not open');
      }
      if (body.plannedFor) {
        this.assertPlannedFor(body.plannedFor, ctx.today);
      }

      const updated = await this.lists.update(
        listId,
        {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.plannedFor !== undefined ? { plannedFor: body.plannedFor } : {}),
        },
        tx,
      );
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'SHOPPING_LIST_UPDATED',
          entityType: 'shopping_list',
          entityId: listId,
          after: body,
        },
        tx,
      );
      return toListDetailDto(updated);
    });
  }

  async remove(ctx: HouseholdContext, listId: string) {
    return this.uow.run(async (tx) => {
      const locked = await this.lists.lockForUpdate(ctx.householdId, listId, tx);
      if (!locked) throw DomainError.notFound();
      const list = await this.lists.findHeader(ctx.householdId, listId, tx);
      if (!list) throw DomainError.notFound();
      if (list.status !== 'OPEN') {
        throw DomainError.conflict(ErrorCodes.LIST_NOT_OPEN, 'Only open lists can be deleted');
      }
      if (ctx.role === 'MEMBER' && list.createdByMemberId !== ctx.memberId) {
        throw DomainError.forbidden();
      }

      await this.lists.delete(listId, tx);
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'SHOPPING_LIST_DELETED',
          entityType: 'shopping_list',
          entityId: listId,
          before: { name: list.name, status: list.status },
        },
        tx,
      );
      return { ok: true };
    });
  }

  async addItems(ctx: HouseholdContext, listId: string, body: AddShoppingListItemsInput) {
    return this.uow.run(async (tx) => {
      const locked = await this.lists.lockForUpdate(ctx.householdId, listId, tx);
      if (!locked) throw DomainError.notFound();
      if (locked.status !== 'OPEN') {
        throw DomainError.conflict(ErrorCodes.LIST_NOT_OPEN, 'List is not open');
      }

      const existing = await this.items.countForList(listId, tx);
      if (existing + body.items.length > MAX_SHOPPING_LIST_ITEMS) {
        throw new DomainError(ErrorCodes.TOO_MANY_ITEMS, 'Too many items on the list', 422, {
          max: MAX_SHOPPING_LIST_ITEMS,
          current: existing,
        });
      }

      const maxSort = await this.items.maxSortOrder(listId, tx);
      await this.items.createMany(
        body.items.map((item, index) => ({
          id: uuidv7(),
          householdId: ctx.householdId,
          shoppingListId: listId,
          name: item.name,
          normalizedName: normalizeItemName(item.name),
          quantity: item.quantity,
          unit: item.unit ?? null,
          estimatedPrice: item.estimatedPrice ?? null,
          sortOrder: maxSort + 1 + index,
        })),
        tx,
      );

      const list = await this.lists.findById(ctx.householdId, listId, tx);
      return toListDetailDto(list!);
    });
  }

  async updateItem(
    ctx: HouseholdContext,
    listId: string,
    itemId: string,
    body: UpdateShoppingListItemInput,
  ) {
    return this.uow.run(async (tx) => {
      const locked = await this.lists.lockForShare(ctx.householdId, listId, tx);
      if (!locked) throw DomainError.notFound();
      if (locked.status !== 'OPEN') {
        throw DomainError.conflict(ErrorCodes.LIST_NOT_OPEN, 'List is not open');
      }

      const item = await this.items.findById(ctx.householdId, listId, itemId, tx);
      if (!item) throw DomainError.notFound();

      const nextPurchased = body.isPurchased ?? item.isPurchased;
      if (body.actualPrice !== undefined && body.actualPrice !== null && !nextPurchased) {
        throw new DomainError(
          ErrorCodes.PRICE_REQUIRES_PURCHASE,
          'actualPrice requires the item to be purchased',
          422,
          { field: 'actualPrice' },
        );
      }

      const updated = await this.items.update(
        itemId,
        {
          ...(body.name !== undefined
            ? { name: body.name, normalizedName: normalizeItemName(body.name) }
            : {}),
          ...(body.quantity !== undefined ? { quantity: body.quantity } : {}),
          ...(body.unit !== undefined ? { unit: body.unit } : {}),
          ...(body.estimatedPrice !== undefined ? { estimatedPrice: body.estimatedPrice } : {}),
          ...(body.actualPrice !== undefined ? { actualPrice: body.actualPrice } : {}),
          ...(body.isPurchased !== undefined
            ? {
                isPurchased: body.isPurchased,
                purchasedAt: body.isPurchased ? this.clock.now() : null,
              }
            : {}),
        },
        tx,
      );

      const list = await this.lists.findById(ctx.householdId, listId, tx);
      const totals = toListDetailDto(list!);
      return {
        item: toItemDto(updated),
        estimatedTotal: totals.estimatedTotal,
        actualTotal: totals.actualTotal,
        remainingEstimated: totals.remainingEstimated,
        missingEstimateCount: totals.missingEstimateCount,
      };
    });
  }

  async removeItem(ctx: HouseholdContext, listId: string, itemId: string) {
    return this.uow.run(async (tx) => {
      const locked = await this.lists.lockForShare(ctx.householdId, listId, tx);
      if (!locked) throw DomainError.notFound();
      if (locked.status !== 'OPEN') {
        throw DomainError.conflict(ErrorCodes.LIST_NOT_OPEN, 'List is not open');
      }
      const item = await this.items.findById(ctx.householdId, listId, itemId, tx);
      if (!item) throw DomainError.notFound();
      await this.items.delete(itemId, tx);
      const list = await this.lists.findById(ctx.householdId, listId, tx);
      return toListDetailDto(list!);
    });
  }

  async complete(
    ctx: HouseholdContext,
    listId: string,
    body: CompleteShoppingListInput,
    idempotencyKey?: string,
  ): Promise<{ body: unknown; replayed: boolean }> {
    if (!idempotencyKey) {
      throw new DomainError(ErrorCodes.IDEMPOTENCY_KEY_REQUIRED, 'Idempotency-Key required', 400);
    }
    const requestHash = this.idempotency.hashBody({ listId, ...body });

    try {
      const result = await this.uow.run(async (tx) => {
        const begin = await this.idempotency.begin(
          ctx.userId,
          COMPLETE_ROUTE,
          idempotencyKey,
          requestHash,
          ctx.householdId,
          tx,
        );
        if (begin !== 'proceed') return { body: begin.responseBody, replayed: true };

        const locked = await this.lists.lockForUpdate(ctx.householdId, listId, tx);
        if (!locked) throw DomainError.notFound();
        if (locked.status !== 'OPEN') {
          throw DomainError.conflict(ErrorCodes.LIST_NOT_OPEN, 'List is not open');
        }

        const list = await this.lists.findById(ctx.householdId, listId, tx);
        if (!list) throw DomainError.notFound();

        const purchased = list.items.filter((i) => i.isPurchased);
        if (purchased.length === 0) {
          throw new DomainError(
            ErrorCodes.NO_PURCHASED_ITEMS,
            'At least one purchased item is required',
            422,
          );
        }

        const { itemSum, purchasedWithActual } = sumPurchasedActuals(list.items);
        let totalAmount = body.totalAmount;
        if (totalAmount === undefined) {
          if (purchasedWithActual === 0) {
            throw new DomainError(
              ErrorCodes.TOTAL_REQUIRED,
              'Receipt total is required when no purchased items have prices',
              422,
              { field: 'totalAmount' },
            );
          }
          totalAmount = itemSum;
        }

        const amountIssue = expenseAmountIssue(totalAmount);
        if (amountIssue) {
          throw new DomainError(amountIssue, 'Invalid total amount', 422, { field: 'totalAmount' });
        }

        const expenseDate = body.expenseDate ?? ctx.today;
        const dateIssue = expenseDateIssue(expenseDate, ctx.today);
        if (dateIssue) {
          throw new DomainError(dateIssue, 'Invalid expense date', 422, {
            field: 'expenseDate',
            today: ctx.today,
          });
        }

        const categoryId = await this.resolveCategoryId(ctx.householdId, body.categoryId, tx);
        if (body.paymentMethodId) {
          await this.refs.assertPaymentMethodUsable(ctx.householdId, body.paymentMethodId, tx);
        }
        const paidByMemberId = body.paidByMemberId ?? ctx.memberId;
        if (body.paidByMemberId) {
          await this.refs.assertActiveMember(ctx.householdId, body.paidByMemberId, tx);
        }

        if (shouldCheckDuplicates(body.confirmDuplicate)) {
          const candidates = await this.expenses.findDuplicateCandidates(
            ctx.householdId,
            {
              amount: totalAmount,
              categoryId,
              ...duplicateWindow(expenseDate),
            },
            MAX_DUPLICATE_CANDIDATES,
            tx,
          );
          if (candidates.length > 0) {
            throw DomainError.conflict(
              ErrorCodes.POSSIBLE_DUPLICATE_EXPENSE,
              'A similar expense already exists',
              { candidates: candidates.map((c) => toExpenseDto(c)) },
            );
          }
        }

        const expenseId = uuidv7();
        const expense = await this.expenses.create(
          {
            id: expenseId,
            householdId: ctx.householdId,
            categoryId,
            paymentMethodId: body.paymentMethodId ?? null,
            paidByMemberId,
            createdByMemberId: ctx.memberId,
            amount: totalAmount,
            expenseDate,
            description: `Groceries: ${list.name}`,
            notes: null,
            sourceType: 'GROCERY_TRIP',
          },
          tx,
        );

        const completed = await this.lists.markCompleted(
          listId,
          { expenseId, completedAt: this.clock.now() },
          tx,
        );

        let carriedOverListId: string | null = null;
        if (body.carryOverUnpurchased) {
          const unpurchased = list.items.filter((i) => !i.isPurchased);
          if (unpurchased.length > 0) {
            const openCount = await this.lists.countOpen(ctx.householdId, tx);
            if (openCount < MAX_OPEN_SHOPPING_LISTS) {
              carriedOverListId = uuidv7();
              await this.lists.create(
                {
                  id: carriedOverListId,
                  householdId: ctx.householdId,
                  name: `${list.name} (carried over)`,
                  plannedFor: null,
                  createdByMemberId: ctx.memberId,
                },
                tx,
              );
              await this.items.createMany(
                unpurchased.map((item, index) => ({
                  id: uuidv7(),
                  householdId: ctx.householdId,
                  shoppingListId: carriedOverListId!,
                  name: item.name,
                  normalizedName: item.normalizedName,
                  quantity: formatQuantityRaw(item.quantity),
                  unit: item.unit,
                  estimatedPrice: item.estimatedPrice ? formatMoney(item.estimatedPrice) : null,
                  sortOrder: index,
                })),
                tx,
              );
            }
          }
        }

        const difference = subtractMoney(totalAmount, itemSum);
        const response = {
          list: toListDetailDto(completed),
          expense: toExpenseDto(expense),
          itemSum,
          difference,
          carriedOverListId,
        };

        await this.audit.record(
          {
            householdId: ctx.householdId,
            actorUserId: ctx.userId,
            action: 'EXPENSE_CREATED',
            entityType: 'expense',
            entityId: expenseId,
            after: { ...toExpenseSnapshot(expense), sourceType: 'GROCERY_TRIP', shoppingListId: listId },
          },
          tx,
        );
        await this.audit.record(
          {
            householdId: ctx.householdId,
            actorUserId: ctx.userId,
            action: 'SHOPPING_LIST_COMPLETED',
            entityType: 'shopping_list',
            entityId: listId,
            after: {
              expenseId,
              itemSum,
              totalAmount,
              difference,
              carriedOverListId,
            },
          },
          tx,
        );

        await this.idempotency.complete(
          ctx.userId,
          COMPLETE_ROUTE,
          idempotencyKey,
          201,
          response,
          tx,
        );
        return { body: response, replayed: false };
      });

      if (!result.replayed) {
        void this.budgetAlerts.evaluate(ctx.householdId, ctx.today);
      }
      return result;
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw DomainError.conflict(
          ErrorCodes.IDEMPOTENCY_KEY_REUSE,
          'Request with this key is in progress',
        );
      }
      throw err;
    }
  }

  async reopen(ctx: HouseholdContext, listId: string, body: ReopenShoppingListInput) {
    if (ctx.role === 'MEMBER') throw DomainError.forbidden();

    return this.uow.run(async (tx) => {
      const locked = await this.lists.lockForUpdate(ctx.householdId, listId, tx);
      if (!locked) throw DomainError.notFound();
      if (locked.status !== 'COMPLETED') {
        throw DomainError.conflict(
          ErrorCodes.LIST_NOT_COMPLETED,
          'Only completed lists can be reopened',
        );
      }

      const list = await this.lists.findById(ctx.householdId, listId, tx);
      if (!list) throw DomainError.notFound();
      const expenseId = list.expenseId;

      if (expenseId) {
        await this.expenses.lockForUpdate(ctx.householdId, expenseId, tx);
        const expense = await this.expenses.findById(ctx.householdId, expenseId, tx);
        if (expense && expense.status === 'ACTIVE') {
          await this.expenses.markVoid(
            expenseId,
            {
              voidedAt: this.clock.now(),
              voidedByMemberId: ctx.memberId,
              voidReason: body.reason,
            },
            tx,
          );
          await this.audit.record(
            {
              householdId: ctx.householdId,
              actorUserId: ctx.userId,
              action: 'EXPENSE_VOIDED',
              entityType: 'expense',
              entityId: expenseId,
              before: { status: 'ACTIVE' },
              after: {
                status: 'VOID',
                reason: body.reason,
                via: 'REOPEN_SHOPPING_LIST',
                shoppingListId: listId,
              },
            },
            tx,
          );
        }
      }

      const reopened = await this.lists.reopen(listId, tx);
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'SHOPPING_LIST_REOPENED',
          entityType: 'shopping_list',
          entityId: listId,
          before: { status: 'COMPLETED', expenseId },
          after: { status: 'OPEN', reason: body.reason },
        },
        tx,
      );
      return toListDetailDto(reopened);
    }).then(async (dto) => {
      void this.budgetAlerts.evaluate(ctx.householdId, ctx.today);
      return dto;
    });
  }

  async archive(ctx: HouseholdContext, listId: string) {
    return this.uow.run(async (tx) => {
      const locked = await this.lists.lockForUpdate(ctx.householdId, listId, tx);
      if (!locked) throw DomainError.notFound();
      if (locked.status === 'ARCHIVED') {
        const list = await this.lists.findById(ctx.householdId, listId, tx);
        return toListDetailDto(list!);
      }
      if (locked.status !== 'OPEN' && locked.status !== 'COMPLETED') {
        throw DomainError.notFound();
      }

      const archived = await this.lists.archive(listId, tx);
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'SHOPPING_LIST_ARCHIVED',
          entityType: 'shopping_list',
          entityId: listId,
          before: { status: locked.status },
          after: { status: 'ARCHIVED' },
        },
        tx,
      );
      return toListDetailDto(archived);
    });
  }

  private assertPlannedFor(date: string, today: string) {
    const issue = plannedForIssue(date, today);
    if (issue === 'DATE_IN_PAST') {
      throw DomainError.validation('plannedFor must be today or later', { field: 'plannedFor' });
    }
    if (issue === 'DATE_TOO_FAR') {
      throw DomainError.validation('plannedFor must be within one year', { field: 'plannedFor' });
    }
  }

  private async resolveCreateItems(
    householdId: string,
    body: CreateShoppingListInput,
    tx: TxClient,
  ) {
    if (body.copyFromListId) {
      const source = await this.lists.findById(householdId, body.copyFromListId, tx);
      if (!source) throw DomainError.notFound();
      return source.items.map((item) => ({
        name: item.name,
        quantity: formatQuantityRaw(item.quantity),
        unit: item.unit ?? undefined,
        estimatedPrice: item.estimatedPrice ? formatMoney(item.estimatedPrice) : undefined,
      }));
    }
    return body.items ?? [];
  }

  private async resolveCategoryId(
    householdId: string,
    categoryId: string | undefined,
    tx: TxClient,
  ): Promise<string> {
    if (categoryId) {
      await this.refs.assertCategoryUsable(householdId, categoryId, tx);
      return categoryId;
    }
    const groceries = await this.categories.findBySystemKey(householdId, 'GROCERIES', tx);
    if (!groceries || !groceries.isActive || groceries.archivedAt) {
      throw new DomainError(
        ErrorCodes.CATEGORY_REQUIRED,
        'Groceries category is unavailable; provide categoryId',
        422,
        { field: 'categoryId' },
      );
    }
    return groceries.id;
  }
}

function formatQuantityRaw(value: { toString(): string }): string {
  const raw = value.toString();
  if (!raw.includes('.')) return raw;
  return raw.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}
