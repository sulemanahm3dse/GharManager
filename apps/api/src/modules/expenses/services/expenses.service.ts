import { Injectable, Inject, forwardRef } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import {
  type CreateExpenseInput,
  ErrorCodes,
  type ExpenseListQuery,
  type UpdateExpenseInput,
} from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { ClockService } from '../../../common/clock/clock.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { isUniqueViolation } from '../../../common/db/prisma-errors';
import { type DbClient, UnitOfWork } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { IdempotencyService } from '../../../common/idempotency/idempotency.service';
import { ExpenseCategoriesRepository } from '../../catalog/repositories/expense-categories.repository';
import { PaymentMethodsRepository } from '../../catalog/repositories/payment-methods.repository';
import { HouseholdsRepository } from '../../households/repositories/households.repository';
import { BudgetAlertService } from '../../notifications/services/budget-alert.service';
import {
  MAX_DUPLICATE_CANDIDATES,
  duplicateWindow,
  shouldCheckDuplicates,
} from '../domain/duplicate-check';
import { expenseAmountIssue } from '../domain/expense-amount';
import { diffExpense, emptyToNull, pickSnapshot } from '../domain/expense-changes';
import { decodeExpenseCursor, encodeExpenseCursor } from '../domain/expense-cursor';
import { expenseDateIssue, fromDbDate } from '../domain/expense-date';
import { isLinkedExpense, linkedVoidAction, lockedFieldsChanged } from '../domain/linked-expense';
import {
  formatMoney,
  toAttachmentDto,
  toExpenseDto,
  toExpenseSnapshot,
  toExpenseSource,
} from '../mappers/expense.mapper';
import { ExpensesRepository } from '../repositories/expenses.repository';

const CREATE_ROUTE = 'POST /households/:id/expenses';

function invalidReference(field: string) {
  return new DomainError(ErrorCodes.INVALID_REFERENCE, 'Invalid reference', 422, { field });
}

/** BR-EXP-9: voided rows are visible to ADMIN and OWNER only. */
export function assertStatusFilterAllowed(ctx: HouseholdContext, status: string) {
  if (status !== 'ACTIVE' && ctx.role === 'MEMBER') throw DomainError.forbidden();
}

@Injectable()
export class ExpensesService {
  constructor(
    private readonly expenses: ExpensesRepository,
    private readonly categories: ExpenseCategoriesRepository,
    private readonly paymentMethods: PaymentMethodsRepository,
    private readonly households: HouseholdsRepository,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly clock: ClockService,
    @Inject(forwardRef(() => BudgetAlertService))
    private readonly budgetAlerts: BudgetAlertService,
  ) {}

  async list(ctx: HouseholdContext, query: ExpenseListQuery) {
    assertStatusFilterAllowed(ctx, query.status);

    const cursor = query.cursor ? decodeExpenseCursor(query.cursor, query.sort) : null;
    if (query.cursor && !cursor) {
      throw DomainError.validation('Invalid cursor', { field: 'cursor' });
    }

    const [rows, totals] = await Promise.all([
      this.expenses.list(ctx.householdId, query, query.sort, cursor, query.limit + 1),
      this.expenses.totals(ctx.householdId, query),
    ]);
    const hasMore = rows.length > query.limit;
    const page = rows.slice(0, query.limit);
    const counts = await this.expenses.countAttachments(
      ctx.householdId,
      page.map((e) => e.id),
    );

    const last = page[page.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeExpenseCursor({
            sort: query.sort,
            expenseDate: fromDbDate(last.expenseDate),
            amount: formatMoney(last.amount),
            id: last.id,
          })
        : null;

    return {
      data: page.map((e) => toExpenseDto(e, counts.get(e.id) ?? 0)),
      page: { nextCursor, hasMore },
      totals: { count: totals.count, sum: formatMoney(totals.sum) },
    };
  }

  async create(
    ctx: HouseholdContext,
    body: CreateExpenseInput,
    idempotencyKey?: string,
  ): Promise<{ body: unknown; replayed: boolean }> {
    if (!idempotencyKey) {
      throw new DomainError(ErrorCodes.IDEMPOTENCY_KEY_REQUIRED, 'Idempotency-Key required', 400);
    }
    const requestHash = this.idempotency.hashBody(body);

    try {
      // The key is reserved inside the transaction so validation and duplicate 409s leave it reusable.
      const result = await this.uow.run(async (tx) => {
        const begin = await this.idempotency.begin(
          ctx.userId,
          CREATE_ROUTE,
          idempotencyKey,
          requestHash,
          ctx.householdId,
          tx,
        );
        if (begin !== 'proceed') return { body: begin.responseBody, replayed: true };

        this.assertAmount(body.amount);
        this.assertDate(body.expenseDate, ctx.today);
        await this.assertCategoryUsable(ctx.householdId, body.categoryId, tx);
        if (body.paymentMethodId) {
          await this.assertPaymentMethodUsable(ctx.householdId, body.paymentMethodId, tx);
        }
        const paidByMemberId = body.paidByMemberId ?? ctx.memberId;
        if (body.paidByMemberId) {
          await this.assertActiveMember(ctx.householdId, body.paidByMemberId, tx);
        }

        if (shouldCheckDuplicates(body.confirmDuplicate)) {
          const candidates = await this.expenses.findDuplicateCandidates(
            ctx.householdId,
            {
              amount: body.amount,
              categoryId: body.categoryId,
              ...duplicateWindow(body.expenseDate),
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

        const id = uuidv7();
        const created = await this.expenses.create(
          {
            id,
            householdId: ctx.householdId,
            categoryId: body.categoryId,
            paymentMethodId: body.paymentMethodId ?? null,
            paidByMemberId,
            createdByMemberId: ctx.memberId,
            amount: body.amount,
            expenseDate: body.expenseDate,
            description: emptyToNull(body.description),
            notes: emptyToNull(body.notes),
          },
          tx,
        );
        await this.audit.record(
          {
            householdId: ctx.householdId,
            actorUserId: ctx.userId,
            action: 'EXPENSE_CREATED',
            entityType: 'expense',
            entityId: id,
            after: toExpenseSnapshot(created),
          },
          tx,
        );

        const response = { ...toExpenseDto(created), warnings: [] as string[] };
        await this.idempotency.complete(
          ctx.userId,
          CREATE_ROUTE,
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

  async get(ctx: HouseholdContext, expenseId: string) {
    const expense = await this.expenses.findDetail(ctx.householdId, expenseId);
    if (!expense) throw DomainError.notFound();
    const attachments = await this.expenses.listAttachments(ctx.householdId, expenseId);
    return {
      ...toExpenseDto(expense, attachments.length),
      attachments: attachments.map(toAttachmentDto),
      source: toExpenseSource(expense),
    };
  }

  async update(ctx: HouseholdContext, expenseId: string, body: UpdateExpenseInput) {
    return this.uow.run(async (tx) => {
      if (!(await this.expenses.lockForUpdate(ctx.householdId, expenseId, tx))) {
        throw DomainError.notFound();
      }
      const existing = await this.expenses.findById(ctx.householdId, expenseId, tx);
      if (!existing) throw DomainError.notFound();

      if (existing.status === 'VOID') {
        throw DomainError.conflict(ErrorCodes.EXPENSE_VOID, 'Expense is void');
      }
      if (ctx.role === 'MEMBER' && existing.createdByMemberId !== ctx.memberId) {
        throw DomainError.forbidden();
      }
      if (new Date(body.updatedAt).getTime() !== existing.updatedAt.getTime()) {
        throw DomainError.conflict(ErrorCodes.STALE_WRITE, 'Expense was changed by someone else', {
          updatedAt: existing.updatedAt.toISOString(),
        });
      }

      const before = toExpenseSnapshot(existing);
      const { updatedAt: _updatedAt, ...patch } = body;
      const changes = diffExpense(before, patch);
      const changedFields = Object.keys(changes);
      if (changedFields.length === 0) {
        throw new DomainError(ErrorCodes.NO_CHANGES, 'No changes', 422);
      }

      if (isLinkedExpense(existing.sourceType)) {
        const locked = lockedFieldsChanged(changedFields);
        if (locked.length > 0) {
          throw DomainError.conflict(
            ErrorCodes.LINKED_EXPENSE,
            'Edit this expense through its source record',
            { fields: locked, sourceType: existing.sourceType },
          );
        }
      }

      if (changes.amount !== undefined) this.assertAmount(changes.amount);
      if (changes.expenseDate !== undefined) this.assertDate(changes.expenseDate, ctx.today);
      if (changes.categoryId !== undefined) {
        await this.assertCategoryUsable(ctx.householdId, changes.categoryId, tx);
      }
      if (changes.paymentMethodId) {
        await this.assertPaymentMethodUsable(ctx.householdId, changes.paymentMethodId, tx);
      }
      if (changes.paidByMemberId) {
        await this.assertActiveMember(ctx.householdId, changes.paidByMemberId, tx);
      }

      const updated = await this.expenses.update(expenseId, changes, tx);
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'EXPENSE_UPDATED',
          entityType: 'expense',
          entityId: expenseId,
          before: pickSnapshot(before, changedFields),
          after: pickSnapshot({ ...before, ...changes }, changedFields),
        },
        tx,
      );
      const counts = await this.expenses.countAttachments(ctx.householdId, [expenseId], tx);
      return toExpenseDto(updated, counts.get(expenseId) ?? 0);
    });
  }

  async void(ctx: HouseholdContext, expenseId: string, reason: string) {
    if (ctx.role === 'MEMBER') throw DomainError.forbidden();

    return this.uow.run(async (tx) => {
      if (!(await this.expenses.lockForUpdate(ctx.householdId, expenseId, tx))) {
        throw DomainError.notFound();
      }
      const existing = await this.expenses.findById(ctx.householdId, expenseId, tx);
      if (!existing) throw DomainError.notFound();

      if (existing.status === 'VOID') {
        throw DomainError.conflict(ErrorCodes.ALREADY_VOID, 'Expense is already void');
      }
      if (isLinkedExpense(existing.sourceType)) {
        throw DomainError.conflict(
          ErrorCodes.LINKED_EXPENSE,
          'Void this expense through its source record',
          { action: linkedVoidAction(existing.sourceType), sourceType: existing.sourceType },
        );
      }

      const updated = await this.expenses.markVoid(
        expenseId,
        { voidedAt: this.clock.now(), voidedByMemberId: ctx.memberId, voidReason: reason },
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
          after: { status: 'VOID', reason },
        },
        tx,
      );
      const counts = await this.expenses.countAttachments(ctx.householdId, [expenseId], tx);
      return toExpenseDto(updated, counts.get(expenseId) ?? 0);
    });
  }

  async history(ctx: HouseholdContext, expenseId: string) {
    if (ctx.role === 'MEMBER') throw DomainError.forbidden();
    const expense = await this.expenses.findById(ctx.householdId, expenseId);
    if (!expense) throw DomainError.notFound();

    const rows = await this.expenses.listHistory(ctx.householdId, expenseId);
    return {
      data: rows.map((r) => ({
        at: r.createdAt.toISOString(),
        actor: r.actor ? { userId: r.actor.id, fullName: r.actor.fullName } : null,
        action: r.action,
        before: r.before,
        after: r.after,
      })),
    };
  }

  private assertAmount(amount: string) {
    const issue = expenseAmountIssue(amount);
    if (issue) throw new DomainError(issue, 'Invalid amount', 422, { field: 'amount' });
  }

  private assertDate(expenseDate: string, today: string) {
    const issue = expenseDateIssue(expenseDate, today);
    if (issue) {
      throw new DomainError(issue, 'Invalid expense date', 422, { field: 'expenseDate', today });
    }
  }

  private async assertCategoryUsable(householdId: string, categoryId: string, db: DbClient) {
    const category = await this.categories.findById(householdId, categoryId, db);
    if (!category) throw invalidReference('categoryId');
    if (!category.isActive || category.archivedAt) {
      throw new DomainError(ErrorCodes.CATEGORY_INACTIVE, 'Category is inactive', 422, {
        field: 'categoryId',
      });
    }
  }

  private async assertPaymentMethodUsable(householdId: string, methodId: string, db: DbClient) {
    const method = await this.paymentMethods.findById(householdId, methodId, db);
    if (!method || !method.isActive || method.archivedAt) {
      throw invalidReference('paymentMethodId');
    }
  }

  private async assertActiveMember(householdId: string, memberId: string, db: DbClient) {
    const member = await this.households.findMember(householdId, memberId, db);
    if (!member || member.status !== 'ACTIVE') throw invalidReference('paidByMemberId');
  }
}
