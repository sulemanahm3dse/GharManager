import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import {
  type CreateRecurringExpenseInput,
  ErrorCodes,
  type UpdateRecurringExpenseInput,
} from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { isUniqueViolation } from '../../../common/db/prisma-errors';
import { type DbClient, type TxClient, UnitOfWork } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { IdempotencyService } from '../../../common/idempotency/idempotency.service';
import { formatMoney } from '../../expenses/mappers/expense.mapper';
import {
  MAX_ACTIVE_RECURRING_RULES,
  NEXT_OCCURRENCES_SHOWN,
  type RecurrenceIssueField,
  type RecurrenceSchedule,
  type RuleAction,
  type RuleStatus,
  canCreateActiveRule,
  firstFutureDate,
  lifecycleTarget,
  mergeSchedule,
  plannedDatesFrom,
  recurrenceIssue,
  resolveSchedule,
  sameSchedule,
} from '../domain/recurrence';
import { diffRule, pickFields } from '../domain/rule-changes';
import { toRuleDto, toRuleSnapshot, toSchedule } from '../mappers/recurring.mapper';
import { RecurringExpensesRepository } from '../repositories/recurring-expenses.repository';
import {
  type OccurrenceRow,
  RecurringOccurrencesRepository,
} from '../repositories/recurring-occurrences.repository';
import { ReferenceChecksService } from './reference-checks.service';

const CREATE_ROUTE = 'POST /households/:id/recurring-expenses';

const LIFECYCLE_AUDIT: Record<RuleAction, string> = {
  pause: 'RECURRING_RULE_PAUSED',
  resume: 'RECURRING_RULE_RESUMED',
  end: 'RECURRING_RULE_ENDED',
};

function invalidRecurrence(field: RecurrenceIssueField) {
  return new DomainError(ErrorCodes.INVALID_RECURRENCE, 'Invalid recurrence', 422, { field });
}

function assertManager(ctx: HouseholdContext) {
  if (ctx.role === 'MEMBER') throw DomainError.forbidden();
}

@Injectable()
export class RecurringRulesService {
  constructor(
    private readonly rules: RecurringExpensesRepository,
    private readonly occurrences: RecurringOccurrencesRepository,
    private readonly refs: ReferenceChecksService,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async list(ctx: HouseholdContext, status?: RuleStatus) {
    const rows = await this.rules.list(ctx.householdId, status);
    const next = await this.nextOccurrences(ctx, rows.map((r) => r.id));
    return { data: rows.map((r) => toRuleDto(r, next.get(r.id))) };
  }

  async get(ctx: HouseholdContext, ruleId: string) {
    const rule = await this.rules.findById(ctx.householdId, ruleId);
    if (!rule) throw DomainError.notFound();
    const next = await this.nextOccurrences(ctx, [rule.id]);
    return toRuleDto(rule, next.get(rule.id));
  }

  async create(
    ctx: HouseholdContext,
    body: CreateRecurringExpenseInput,
    idempotencyKey?: string,
  ): Promise<{ body: unknown; replayed: boolean }> {
    assertManager(ctx);
    if (!idempotencyKey) {
      throw new DomainError(ErrorCodes.IDEMPOTENCY_KEY_REQUIRED, 'Idempotency-Key required', 400);
    }
    const requestHash = this.idempotency.hashBody(body);

    try {
      return await this.uow.run(async (tx) => {
        const begin = await this.idempotency.begin(
          ctx.userId,
          CREATE_ROUTE,
          idempotencyKey,
          requestHash,
          ctx.householdId,
          tx,
        );
        if (begin !== 'proceed') return { body: begin.responseBody, replayed: true };

        const issue = recurrenceIssue(body);
        if (issue) throw invalidRecurrence(issue);
        const schedule = resolveSchedule(body);

        await this.refs.assertCategoryUsable(ctx.householdId, body.categoryId, tx);
        if (body.paymentMethodId) {
          await this.refs.assertPaymentMethodUsable(ctx.householdId, body.paymentMethodId, tx);
        }
        if (body.paidByMemberId) {
          await this.refs.assertActiveMember(ctx.householdId, body.paidByMemberId, tx);
        }
        await this.assertActiveRuleCapacity(ctx.householdId, tx);

        const id = uuidv7();
        const created = await this.rules.create(
          {
            id,
            householdId: ctx.householdId,
            createdByMemberId: ctx.memberId,
            name: body.name,
            categoryId: body.categoryId,
            paymentMethodId: body.paymentMethodId ?? null,
            paidByMemberId: body.paidByMemberId ?? null,
            amount: body.amount,
            autoConfirm: body.autoConfirm ?? false,
            ...schedule,
          },
          tx,
        );
        await this.occurrences.createPlanned(
          ctx.householdId,
          id,
          plannedDatesFrom(schedule, ctx.today, ctx.today),
          body.amount,
          tx,
        );
        await this.audit.record(
          {
            householdId: ctx.householdId,
            actorUserId: ctx.userId,
            action: 'RECURRING_RULE_CREATED',
            entityType: 'recurring_expense',
            entityId: id,
            after: toRuleSnapshot(created),
          },
          tx,
        );

        const next = await this.nextOccurrences(ctx, [id], tx);
        const response = toRuleDto(created, next.get(id));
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

  /** REC-03, BR-REC-8: only future PLANNED occurrences follow the new amount and schedule. */
  async update(ctx: HouseholdContext, ruleId: string, body: UpdateRecurringExpenseInput) {
    assertManager(ctx);

    return this.uow.run(async (tx) => {
      if (!(await this.rules.lockForUpdate(ctx.householdId, ruleId, tx))) {
        throw DomainError.notFound();
      }
      const existing = await this.rules.findById(ctx.householdId, ruleId, tx);
      if (!existing) throw DomainError.notFound();

      if (existing.status === 'ENDED') {
        throw DomainError.conflict(ErrorCodes.INVALID_STATE, 'Recurring expense has ended', {
          status: existing.status,
        });
      }
      if (new Date(body.updatedAt).getTime() !== existing.updatedAt.getTime()) {
        throw DomainError.conflict(ErrorCodes.STALE_WRITE, 'Rule was changed by someone else', {
          updatedAt: existing.updatedAt.toISOString(),
        });
      }

      const { updatedAt: _updatedAt, ...patch } = body;
      const currentSchedule = toSchedule(existing);
      const merged = mergeSchedule(currentSchedule, patch);
      const issue = recurrenceIssue(merged);
      if (issue) throw invalidRecurrence(issue);
      const schedule = resolveSchedule(merged);

      const before = toRuleSnapshot(existing);
      const changes = diffRule(before, {
        name: patch.name,
        categoryId: patch.categoryId,
        paymentMethodId: patch.paymentMethodId,
        paidByMemberId: patch.paidByMemberId,
        amount: patch.amount,
        autoConfirm: patch.autoConfirm,
        ...schedule,
      });
      const changedFields = Object.keys(changes);
      if (changedFields.length === 0) {
        throw new DomainError(ErrorCodes.NO_CHANGES, 'No changes', 422);
      }

      if (changes.categoryId !== undefined) {
        await this.refs.assertCategoryUsable(ctx.householdId, changes.categoryId, tx);
      }
      if (changes.paymentMethodId) {
        await this.refs.assertPaymentMethodUsable(ctx.householdId, changes.paymentMethodId, tx);
      }
      if (changes.paidByMemberId) {
        await this.refs.assertActiveMember(ctx.householdId, changes.paidByMemberId, tx);
      }

      const updated = await this.rules.update(ruleId, changes, tx);
      if (!sameSchedule(currentSchedule, schedule) || changes.amount !== undefined) {
        await this.regenerateFuture(ctx, ruleId, updated.status, schedule, formatMoney(updated.amount), tx);
      }

      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'RECURRING_RULE_UPDATED',
          entityType: 'recurring_expense',
          entityId: ruleId,
          before: pickFields(before, changedFields),
          after: pickFields({ ...before, ...changes }, changedFields),
        },
        tx,
      );

      const next = await this.nextOccurrences(ctx, [ruleId], tx);
      return toRuleDto(updated, next.get(ruleId));
    });
  }

  /** REC-04 */
  async changeStatus(ctx: HouseholdContext, ruleId: string, action: RuleAction) {
    assertManager(ctx);

    return this.uow.run(async (tx) => {
      if (!(await this.rules.lockForUpdate(ctx.householdId, ruleId, tx))) {
        throw DomainError.notFound();
      }
      const existing = await this.rules.findById(ctx.householdId, ruleId, tx);
      if (!existing) throw DomainError.notFound();

      const target = lifecycleTarget(existing.status, action);
      if (!target) {
        throw DomainError.conflict(ErrorCodes.INVALID_STATE, `Cannot ${action} this rule`, {
          status: existing.status,
        });
      }
      if (action === 'resume') await this.assertActiveRuleCapacity(ctx.householdId, tx);

      const updated = await this.rules.update(ruleId, { status: target }, tx);
      if (action === 'resume') {
        await this.occurrences.createPlanned(
          ctx.householdId,
          ruleId,
          plannedDatesFrom(toSchedule(updated), ctx.today, ctx.today),
          formatMoney(updated.amount),
          tx,
        );
      } else if (action === 'end') {
        await this.occurrences.deletePlannedFrom(
          ctx.householdId,
          ruleId,
          firstFutureDate(ctx.today),
          tx,
        );
      }

      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: LIFECYCLE_AUDIT[action],
          entityType: 'recurring_expense',
          entityId: ruleId,
          before: { status: existing.status },
          after: { status: target },
        },
        tx,
      );

      const next = await this.nextOccurrences(ctx, [ruleId], tx);
      return toRuleDto(updated, next.get(ruleId));
    });
  }

  private async regenerateFuture(
    ctx: HouseholdContext,
    ruleId: string,
    status: RuleStatus,
    schedule: RecurrenceSchedule,
    amount: string,
    db: DbClient,
  ) {
    const from = firstFutureDate(ctx.today);
    await this.occurrences.deletePlannedFrom(ctx.householdId, ruleId, from, db);
    if (status !== 'ACTIVE') return;
    await this.occurrences.createPlanned(
      ctx.householdId,
      ruleId,
      plannedDatesFrom(schedule, from, ctx.today),
      amount,
      db,
    );
  }

  private async assertActiveRuleCapacity(householdId: string, tx: TxClient) {
    await this.rules.lockActiveRuleCount(householdId, tx);
    const active = await this.rules.countActive(householdId, tx);
    if (!canCreateActiveRule(active)) {
      throw DomainError.conflict(
        ErrorCodes.RECURRING_LIMIT_REACHED,
        'Active recurring expense limit reached',
        { limit: MAX_ACTIVE_RECURRING_RULES },
      );
    }
  }

  private async nextOccurrences(
    ctx: HouseholdContext,
    ruleIds: string[],
    db?: DbClient,
  ): Promise<Map<string, OccurrenceRow[]>> {
    const rows = await this.occurrences.listPlannedForRules(ctx.householdId, ruleIds, ctx.today, db);
    const byRule = new Map<string, OccurrenceRow[]>();
    for (const row of rows) {
      const list = byRule.get(row.recurringExpenseId) ?? [];
      if (list.length < NEXT_OCCURRENCES_SHOWN) list.push(row);
      byRule.set(row.recurringExpenseId, list);
    }
    return byRule;
  }
}
