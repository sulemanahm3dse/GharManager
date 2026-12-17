import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import { type ConfirmOccurrenceInput, ErrorCodes } from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { ClockService } from '../../../common/clock/clock.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { isUniqueViolation } from '../../../common/db/prisma-errors';
import { type DbClient, type TxClient, UnitOfWork } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { IdempotencyService } from '../../../common/idempotency/idempotency.service';
import { expenseAmountIssue } from '../../expenses/domain/expense-amount';
import { addDays, expenseDateIssue, fromDbDate } from '../../expenses/domain/expense-date';
import {
  formatMoney,
  toExpenseDto,
  toExpenseSnapshot,
} from '../../expenses/mappers/expense.mapper';
import { ExpensesRepository } from '../../expenses/repositories/expenses.repository';
import { toOccurrenceDto } from '../mappers/recurring.mapper';
import {
  type OccurrenceFilters,
  type OccurrenceWithRule,
  RecurringOccurrencesRepository,
} from '../repositories/recurring-occurrences.repository';
import { ReferenceChecksService } from './reference-checks.service';

const CONFIRM_ROUTE = 'POST /households/:id/recurring-occurrences/:occurrenceId/confirm';

/** REC-05 returns a bounded list, not a page. */
const MAX_OCCURRENCES_LISTED = 500;

function notPlanned(status: string) {
  return DomainError.conflict(ErrorCodes.OCCURRENCE_NOT_PLANNED, 'Occurrence is not planned', {
    status,
  });
}

@Injectable()
export class RecurringOccurrencesService {
  constructor(
    private readonly occurrences: RecurringOccurrencesRepository,
    private readonly expenses: ExpensesRepository,
    private readonly refs: ReferenceChecksService,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly clock: ClockService,
  ) {}

  async list(ctx: HouseholdContext, filters: OccurrenceFilters) {
    const rows = await this.occurrences.list(ctx.householdId, filters, MAX_OCCURRENCES_LISTED);
    return { data: rows.map(toOccurrenceDto) };
  }

  /** Dashboard "Needs confirmation": PLANNED dated today or earlier, plus the next `aheadDays`. */
  async needsConfirmation(ctx: HouseholdContext, aheadDays: number, take: number) {
    const until = addDays(ctx.today, aheadDays);
    const [items, count, dueCount] = await Promise.all([
      this.occurrences.listPlannedUntil(ctx.householdId, until, take),
      this.occurrences.countPlannedUntil(ctx.householdId, until),
      this.occurrences.countPlannedUntil(ctx.householdId, ctx.today),
    ]);
    return { count, dueCount, until, items: items.map(toOccurrenceDto) };
  }

  /** REC-06, BR-REC-4: one transaction with the occurrence row locked. */
  async confirm(
    ctx: HouseholdContext,
    occurrenceId: string,
    body: ConfirmOccurrenceInput,
    idempotencyKey?: string,
  ): Promise<{ body: unknown; replayed: boolean }> {
    if (!idempotencyKey) {
      throw new DomainError(ErrorCodes.IDEMPOTENCY_KEY_REQUIRED, 'Idempotency-Key required', 400);
    }
    const requestHash = this.idempotency.hashBody({ occurrenceId, ...body });

    try {
      return await this.uow.run(async (tx) => {
        const begin = await this.idempotency.begin(
          ctx.userId,
          CONFIRM_ROUTE,
          idempotencyKey,
          requestHash,
          ctx.householdId,
          tx,
        );
        if (begin !== 'proceed') return { body: begin.responseBody, replayed: true };

        const occurrence = await this.lockOccurrence(ctx, occurrenceId, tx);
        if (occurrence.status !== 'PLANNED') throw notPlanned(occurrence.status);
        const rule = occurrence.recurringExpense;

        const amount = body.amount ?? formatMoney(occurrence.plannedAmount);
        const amountIssue = expenseAmountIssue(amount);
        if (amountIssue) {
          throw new DomainError(amountIssue, 'Invalid amount', 422, { field: 'amount' });
        }
        const expenseDate = body.expenseDate ?? fromDbDate(occurrence.scheduledDate);
        const dateIssue = expenseDateIssue(expenseDate, ctx.today);
        if (dateIssue) {
          throw new DomainError(dateIssue, 'Invalid expense date', 422, {
            field: 'expenseDate',
            today: ctx.today,
          });
        }
        if (rule.category.archivedAt) {
          throw new DomainError(ErrorCodes.CATEGORY_INACTIVE, 'Category is archived', 422, {
            field: 'categoryId',
          });
        }

        const paymentMethodId = await this.resolvePaymentMethod(
          ctx,
          body.paymentMethodId,
          rule.paymentMethodId,
          tx,
        );
        const paidByMemberId = await this.resolvePayer(
          ctx,
          body.paidByMemberId,
          rule.paidByMemberId,
          tx,
        );

        const expenseId = uuidv7();
        const expense = await this.expenses.create(
          {
            id: expenseId,
            householdId: ctx.householdId,
            categoryId: rule.categoryId,
            paymentMethodId,
            paidByMemberId,
            createdByMemberId: ctx.memberId,
            amount,
            expenseDate,
            description: rule.name,
            notes: null,
            sourceType: 'RECURRING',
          },
          tx,
        );
        const confirmed = await this.occurrences.markConfirmed(
          occurrenceId,
          { expenseId, resolvedByMemberId: ctx.memberId, resolvedAt: this.clock.now() },
          tx,
        );

        await this.audit.record(
          {
            householdId: ctx.householdId,
            actorUserId: ctx.userId,
            action: 'EXPENSE_CREATED',
            entityType: 'expense',
            entityId: expenseId,
            after: { ...toExpenseSnapshot(expense), sourceType: 'RECURRING', occurrenceId },
          },
          tx,
        );
        await this.audit.record(
          {
            householdId: ctx.householdId,
            actorUserId: ctx.userId,
            action: 'OCCURRENCE_CONFIRMED',
            entityType: 'recurring_occurrence',
            entityId: occurrenceId,
            before: { status: 'PLANNED' },
            after: { status: 'CONFIRMED', expenseId, amount },
          },
          tx,
        );

        const response = {
          occurrence: toOccurrenceDto(confirmed),
          expense: { ...toExpenseDto(expense), warnings: [] as string[] },
        };
        await this.idempotency.complete(
          ctx.userId,
          CONFIRM_ROUTE,
          idempotencyKey,
          200,
          response,
          tx,
        );
        return { body: response, replayed: false };
      });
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

  /** REC-07, BR-REC-5 */
  async skip(ctx: HouseholdContext, occurrenceId: string) {
    return this.uow.run(async (tx) => {
      const occurrence = await this.lockOccurrence(ctx, occurrenceId, tx);
      if (occurrence.status !== 'PLANNED') throw notPlanned(occurrence.status);

      const skipped = await this.occurrences.markSkipped(
        occurrenceId,
        { resolvedByMemberId: ctx.memberId, resolvedAt: this.clock.now() },
        tx,
      );
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'OCCURRENCE_SKIPPED',
          entityType: 'recurring_occurrence',
          entityId: occurrenceId,
          before: { status: 'PLANNED' },
          after: { status: 'SKIPPED' },
        },
        tx,
      );
      return toOccurrenceDto(skipped);
    });
  }

  /** REC-08: void the linked expense and return the occurrence to PLANNED (BR section 13). */
  async unconfirm(ctx: HouseholdContext, occurrenceId: string, reason: string) {
    if (ctx.role === 'MEMBER') throw DomainError.forbidden();

    return this.uow.run(async (tx) => {
      const occurrence = await this.lockOccurrence(ctx, occurrenceId, tx);
      const expenseId = occurrence.expenseId;
      if (occurrence.status !== 'CONFIRMED' || !expenseId) {
        throw DomainError.conflict(
          ErrorCodes.OCCURRENCE_NOT_CONFIRMED,
          'Occurrence is not confirmed',
          { status: occurrence.status },
        );
      }

      await this.expenses.lockForUpdate(ctx.householdId, expenseId, tx);
      const expense = await this.expenses.findById(ctx.householdId, expenseId, tx);
      if (expense && expense.status === 'ACTIVE') {
        await this.expenses.markVoid(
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
            after: { status: 'VOID', reason, via: 'UNCONFIRM_OCCURRENCE', occurrenceId },
          },
          tx,
        );
      }

      const reopened = await this.occurrences.reopen(occurrenceId, tx);
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'OCCURRENCE_UNCONFIRMED',
          entityType: 'recurring_occurrence',
          entityId: occurrenceId,
          before: { status: 'CONFIRMED', expenseId },
          after: { status: 'PLANNED', reason },
        },
        tx,
      );
      return toOccurrenceDto(reopened);
    });
  }

  private async lockOccurrence(
    ctx: HouseholdContext,
    occurrenceId: string,
    tx: TxClient,
  ): Promise<OccurrenceWithRule> {
    if (!(await this.occurrences.lockForUpdate(ctx.householdId, occurrenceId, tx))) {
      throw DomainError.notFound();
    }
    const occurrence = await this.occurrences.findById(ctx.householdId, occurrenceId, tx);
    if (!occurrence) throw DomainError.notFound();
    return occurrence;
  }

  /** An explicit choice must be usable; the rule's default silently falls back when it no longer is. */
  private async resolvePaymentMethod(
    ctx: HouseholdContext,
    requested: string | undefined,
    ruleDefault: string | null,
    db: DbClient,
  ): Promise<string | null> {
    if (requested) {
      await this.refs.assertPaymentMethodUsable(ctx.householdId, requested, db);
      return requested;
    }
    if (ruleDefault && (await this.refs.isPaymentMethodUsable(ctx.householdId, ruleDefault, db))) {
      return ruleDefault;
    }
    return null;
  }

  private async resolvePayer(
    ctx: HouseholdContext,
    requested: string | undefined,
    ruleDefault: string | null,
    db: DbClient,
  ): Promise<string> {
    if (requested) {
      await this.refs.assertActiveMember(ctx.householdId, requested, db);
      return requested;
    }
    if (ruleDefault && (await this.refs.isActiveMember(ctx.householdId, ruleDefault, db))) {
      return ruleDefault;
    }
    return ctx.memberId;
  }
}
