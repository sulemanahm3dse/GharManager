import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import {
  type CompleteMaintenanceTaskInput,
  type CreateMaintenanceTaskInput,
  ErrorCodes,
  MAINTENANCE_CATEGORY_SUGGESTIONS,
  MAX_PENDING_MAINTENANCE_TASKS,
  type MaintenanceTaskListQuery,
  type UpdateMaintenanceTaskInput,
  type VoidMaintenanceCompletionInput,
  compareMoney,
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
import { expenseDateIssue, fromDbDate } from '../../expenses/domain/expense-date';
import { toExpenseDto, toExpenseSnapshot } from '../../expenses/mappers/expense.mapper';
import { ExpensesRepository } from '../../expenses/repositories/expenses.repository';
import { BudgetAlertService } from '../../notifications/services/budget-alert.service';
import { ReferenceChecksService } from '../../recurring/services/reference-checks.service';
import {
  anchorDayFromDue,
  computeNextDue,
  maintenanceDueDateIssue,
} from '../domain/next-due';
import { toCompletionDto, toTaskDetailDto, toTaskDto } from '../mappers/maintenance.mapper';
import { MaintenanceCompletionsRepository } from '../repositories/maintenance-completions.repository';
import { MaintenanceTasksRepository } from '../repositories/maintenance-tasks.repository';

const COMPLETE_ROUTE = 'POST /households/:id/maintenance-tasks/:taskId/complete';

@Injectable()
export class MaintenanceTasksService {
  constructor(
    private readonly tasks: MaintenanceTasksRepository,
    private readonly completions: MaintenanceCompletionsRepository,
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

  suggestions() {
    return { data: [...MAINTENANCE_CATEGORY_SUGGESTIONS] };
  }

  async list(ctx: HouseholdContext, query: MaintenanceTaskListQuery) {
    const rows = await this.tasks.list(ctx.householdId, {
      status: query.status,
      overdue: query.overdue,
      category: query.category,
      from: query.from,
      to: query.to,
      today: ctx.today,
    });
    const pendingCount = await this.tasks.countPending(ctx.householdId);
    return {
      data: rows.map((t) => toTaskDto(t, ctx.today)),
      meta: {
        pendingCount,
        pendingLimit: MAX_PENDING_MAINTENANCE_TASKS,
      },
    };
  }

  async get(ctx: HouseholdContext, taskId: string) {
    const task = await this.tasks.findById(ctx.householdId, taskId);
    if (!task) throw DomainError.notFound();
    return toTaskDetailDto(task, ctx.today);
  }

  async create(ctx: HouseholdContext, body: CreateMaintenanceTaskInput) {
    return this.uow.run(async (tx) => {
      const pending = await this.tasks.countPending(ctx.householdId, tx);
      if (pending >= MAX_PENDING_MAINTENANCE_TASKS) {
        throw DomainError.conflict(
          ErrorCodes.TASK_LIMIT_REACHED,
          `Household may have at most ${MAX_PENDING_MAINTENANCE_TASKS} pending tasks`,
          { pendingCount: pending, pendingLimit: MAX_PENDING_MAINTENANCE_TASKS },
        );
      }

      this.assertDueDate(body.dueDate, ctx.today);

      const recurrence = body.recurrence;
      const unit = recurrence?.unit ?? null;
      const every = recurrence?.every ?? null;
      const basis = recurrence?.basis ?? null;
      const anchorDay = unit ? anchorDayFromDue(body.dueDate, unit) : null;

      const id = uuidv7();
      const created = await this.tasks.create(
        {
          id,
          householdId: ctx.householdId,
          title: body.title,
          category: body.category,
          description: body.description ?? null,
          dueDate: body.dueDate,
          estimatedCost: body.estimatedCost ?? null,
          recurrenceUnit: unit,
          recurrenceEvery: every,
          recurrenceBasis: basis,
          recurrenceAnchorDay: anchorDay,
          createdByMemberId: ctx.memberId,
        },
        tx,
      );

      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'MAINTENANCE_TASK_CREATED',
          entityType: 'maintenance_task',
          entityId: id,
          after: { title: body.title, dueDate: body.dueDate, category: body.category },
        },
        tx,
      );

      return toTaskDto(created, ctx.today);
    });
  }

  async update(ctx: HouseholdContext, taskId: string, body: UpdateMaintenanceTaskInput) {
    return this.uow.run(async (tx) => {
      const locked = await this.tasks.lockForUpdate(ctx.householdId, taskId, tx);
      if (!locked) throw DomainError.notFound();
      if (locked.status !== 'PENDING') {
        throw DomainError.conflict(ErrorCodes.TASK_NOT_PENDING, 'Task is not pending');
      }

      const existing = await this.tasks.findHeader(ctx.householdId, taskId, tx);
      if (!existing) throw DomainError.notFound();
      if (new Date(body.updatedAt).getTime() !== existing.updatedAt.getTime()) {
        throw DomainError.conflict(ErrorCodes.STALE_WRITE, 'Task was changed by someone else', {
          updatedAt: existing.updatedAt.toISOString(),
        });
      }

      if (body.dueDate) this.assertDueDate(body.dueDate, ctx.today);

      let recurrenceUnit = existing.recurrenceUnit;
      let recurrenceEvery = existing.recurrenceEvery;
      let recurrenceBasis = existing.recurrenceBasis;
      let recurrenceAnchorDay = existing.recurrenceAnchorDay;

      if (body.recurrence === null) {
        recurrenceUnit = null;
        recurrenceEvery = null;
        recurrenceBasis = null;
        recurrenceAnchorDay = null;
      } else if (body.recurrence) {
        recurrenceUnit = body.recurrence.unit;
        recurrenceEvery = body.recurrence.every;
        recurrenceBasis = body.recurrence.basis;
      }

      const nextDue = body.dueDate ?? fromDbDate(existing.dueDate);
      if (body.dueDate || body.recurrence) {
        recurrenceAnchorDay = recurrenceUnit
          ? anchorDayFromDue(nextDue, recurrenceUnit)
          : null;
      }

      const updated = await this.tasks.update(
        taskId,
        {
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.category !== undefined ? { category: body.category } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.dueDate !== undefined ? { dueDate: body.dueDate } : {}),
          ...(body.estimatedCost !== undefined ? { estimatedCost: body.estimatedCost } : {}),
          ...(body.recurrence !== undefined
            ? {
                recurrenceUnit,
                recurrenceEvery,
                recurrenceBasis,
                recurrenceAnchorDay,
              }
            : body.dueDate !== undefined
              ? { recurrenceAnchorDay }
              : {}),
        },
        tx,
      );

      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'MAINTENANCE_TASK_UPDATED',
          entityType: 'maintenance_task',
          entityId: taskId,
          after: body,
        },
        tx,
      );

      return toTaskDetailDto(updated, ctx.today);
    });
  }

  async cancel(ctx: HouseholdContext, taskId: string) {
    return this.uow.run(async (tx) => {
      const locked = await this.tasks.lockForUpdate(ctx.householdId, taskId, tx);
      if (!locked) throw DomainError.notFound();
      const task = await this.tasks.findHeader(ctx.householdId, taskId, tx);
      if (!task) throw DomainError.notFound();
      if (task.status !== 'PENDING') {
        throw DomainError.conflict(ErrorCodes.TASK_NOT_PENDING, 'Task is not pending');
      }
      if (ctx.role === 'MEMBER' && task.createdByMemberId !== ctx.memberId) {
        throw DomainError.forbidden();
      }

      const updated = await this.tasks.update(taskId, { status: 'CANCELLED' }, tx);
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'MAINTENANCE_TASK_CANCELLED',
          entityType: 'maintenance_task',
          entityId: taskId,
          before: { status: 'PENDING' },
          after: { status: 'CANCELLED' },
        },
        tx,
      );
      return toTaskDetailDto(updated, ctx.today);
    });
  }

  async complete(
    ctx: HouseholdContext,
    taskId: string,
    body: CompleteMaintenanceTaskInput,
    idempotencyKey?: string,
  ): Promise<{ body: unknown; replayed: boolean }> {
    if (!idempotencyKey) {
      throw new DomainError(ErrorCodes.IDEMPOTENCY_KEY_REQUIRED, 'Idempotency-Key required', 400);
    }
    const requestHash = this.idempotency.hashBody({ taskId, ...body });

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

        const locked = await this.tasks.lockForUpdate(ctx.householdId, taskId, tx);
        if (!locked) throw DomainError.notFound();
        if (locked.status !== 'PENDING') {
          throw DomainError.conflict(ErrorCodes.TASK_NOT_PENDING, 'Task is not pending');
        }

        const task = await this.tasks.findById(ctx.householdId, taskId, tx);
        if (!task) throw DomainError.notFound();

        const completedOn = body.completedOn ?? ctx.today;
        const dateIssue = expenseDateIssue(completedOn, ctx.today);
        if (dateIssue) {
          throw new DomainError(dateIssue, 'Invalid completedOn', 422, {
            field: 'completedOn',
            today: ctx.today,
          });
        }

        const actualCost = body.actualCost;
        const hasCost = actualCost != null && compareMoney(actualCost, '0') > 0;
        if (actualCost != null && compareMoney(actualCost, '0') < 0) {
          throw new DomainError(ErrorCodes.AMOUNT_INVALID, 'Invalid actual cost', 422, {
            field: 'actualCost',
          });
        }

        let expenseId: string | null = null;
        let expenseDto: ReturnType<typeof toExpenseDto> | null = null;

        if (hasCost && actualCost) {
          const amountIssue = expenseAmountIssue(actualCost);
          if (amountIssue) {
            throw new DomainError(amountIssue, 'Invalid actual cost', 422, {
              field: 'actualCost',
            });
          }

          const categoryId = await this.resolveRepairsCategory(
            ctx.householdId,
            body.categoryId,
            tx,
          );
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
                amount: actualCost,
                categoryId,
                ...duplicateWindow(completedOn),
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

          expenseId = uuidv7();
          const expense = await this.expenses.create(
            {
              id: expenseId,
              householdId: ctx.householdId,
              categoryId,
              paymentMethodId: body.paymentMethodId ?? null,
              paidByMemberId,
              createdByMemberId: ctx.memberId,
              amount: actualCost,
              expenseDate: completedOn,
              description: `Maintenance: ${task.title}`,
              notes: body.notes ?? null,
              sourceType: 'MAINTENANCE',
            },
            tx,
          );
          expenseDto = toExpenseDto(expense);
          await this.audit.record(
            {
              householdId: ctx.householdId,
              actorUserId: ctx.userId,
              action: 'EXPENSE_CREATED',
              entityType: 'expense',
              entityId: expenseId,
              after: {
                ...toExpenseSnapshot(expense),
                sourceType: 'MAINTENANCE',
                maintenanceTaskId: taskId,
              },
            },
            tx,
          );
        }

        const previousDueDate = fromDbDate(task.dueDate);
        const completionId = uuidv7();
        const completion = await this.completions.create(
          {
            id: completionId,
            householdId: ctx.householdId,
            maintenanceTaskId: taskId,
            completedOn,
            actualCost: actualCost ?? null,
            expenseId,
            notes: body.notes ?? null,
            previousDueDate,
            completedByMemberId: ctx.memberId,
          },
          tx,
        );

        let nextDueDate: string | null = null;
        const isRecurring = !!task.recurrenceUnit && task.recurrenceEvery != null && !!task.recurrenceBasis;

        if (isRecurring) {
          nextDueDate = computeNextDue(
            {
              unit: task.recurrenceUnit!,
              every: task.recurrenceEvery!,
              basis: task.recurrenceBasis!,
              anchorDay: task.recurrenceAnchorDay,
              previousDue: previousDueDate,
            },
            completedOn,
          );
          // After FROM_COMPLETION, refresh anchor to the new due day's day for month/year.
          const newAnchor =
            task.recurrenceUnit === 'MONTH' || task.recurrenceUnit === 'YEAR'
              ? Number(nextDueDate.slice(8, 10))
              : task.recurrenceAnchorDay;
          await this.tasks.update(
            taskId,
            {
              dueDate: nextDueDate,
              status: 'PENDING',
              recurrenceAnchorDay: newAnchor,
            },
            tx,
          );
        } else {
          await this.tasks.update(taskId, { status: 'DONE' }, tx);
        }

        const updated = await this.tasks.findById(ctx.householdId, taskId, tx);
        const response = {
          completion: toCompletionDto(completion),
          task: toTaskDetailDto(updated!, ctx.today),
          nextDueDate,
          expense: expenseDto,
        };

        await this.audit.record(
          {
            householdId: ctx.householdId,
            actorUserId: ctx.userId,
            action: 'MAINTENANCE_TASK_COMPLETED',
            entityType: 'maintenance_task',
            entityId: taskId,
            after: {
              completionId,
              expenseId,
              nextDueDate,
              completedOn,
              actualCost: actualCost ?? null,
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
        return { body: response, replayed: false as const, createdExpense: !!expenseId };
      });

      if (!result.replayed && 'createdExpense' in result && result.createdExpense) {
        void this.budgetAlerts.evaluate(ctx.householdId, ctx.today);
      }
      return { body: result.body, replayed: result.replayed };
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

  async voidCompletion(
    ctx: HouseholdContext,
    completionId: string,
    body: VoidMaintenanceCompletionInput,
  ) {
    if (ctx.role === 'MEMBER') throw DomainError.forbidden();

    const result = await this.uow.run(async (tx) => {
      const completion = await this.completions.findById(ctx.householdId, completionId, tx);
      if (!completion) throw DomainError.notFound();
      if (completion.status === 'VOID') {
        throw DomainError.conflict(ErrorCodes.ALREADY_VOID, 'Completion is already void');
      }

      const locked = await this.tasks.lockForUpdate(
        ctx.householdId,
        completion.maintenanceTaskId,
        tx,
      );
      if (!locked) throw DomainError.notFound();

      const latest = await this.completions.findLatestActive(completion.maintenanceTaskId, tx);
      if (!latest || latest.id !== completionId) {
        throw DomainError.conflict(
          ErrorCodes.NOT_LATEST_COMPLETION,
          'Only the latest active completion can be voided',
        );
      }

      let voidedExpense = false;
      if (completion.expenseId) {
        await this.expenses.lockForUpdate(ctx.householdId, completion.expenseId, tx);
        const expense = await this.expenses.findById(ctx.householdId, completion.expenseId, tx);
        if (expense && expense.status === 'ACTIVE') {
          await this.expenses.markVoid(
            completion.expenseId,
            {
              voidedAt: this.clock.now(),
              voidedByMemberId: ctx.memberId,
              voidReason: body.reason,
            },
            tx,
          );
          voidedExpense = true;
          await this.audit.record(
            {
              householdId: ctx.householdId,
              actorUserId: ctx.userId,
              action: 'EXPENSE_VOIDED',
              entityType: 'expense',
              entityId: completion.expenseId,
              before: { status: 'ACTIVE' },
              after: {
                status: 'VOID',
                reason: body.reason,
                via: 'VOID_MAINTENANCE_COMPLETION',
                completionId,
              },
            },
            tx,
          );
        }
      }

      const voided = await this.completions.markVoid(
        completionId,
        {
          voidedAt: this.clock.now(),
          voidedByMemberId: ctx.memberId,
          voidReason: body.reason,
        },
        tx,
      );

      const previousDue = fromDbDate(completion.previousDueDate);
      const header = await this.tasks.findHeader(
        ctx.householdId,
        completion.maintenanceTaskId,
        tx,
      );
      const updatedTask = await this.tasks.update(
        completion.maintenanceTaskId,
        {
          dueDate: previousDue,
          status: 'PENDING',
          recurrenceAnchorDay: anchorDayFromDue(previousDue, header?.recurrenceUnit ?? null),
        },
        tx,
      );

      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'MAINTENANCE_COMPLETION_VOIDED',
          entityType: 'maintenance_completion',
          entityId: completionId,
          before: { status: 'ACTIVE' },
          after: { status: 'VOID', reason: body.reason, restoredDueDate: previousDue },
        },
        tx,
      );

      return {
        completion: toCompletionDto(voided),
        task: toTaskDetailDto(updatedTask, ctx.today),
        voidedExpense,
      };
    });

    if (result.voidedExpense) {
      void this.budgetAlerts.evaluate(ctx.householdId, ctx.today);
    }
    return { completion: result.completion, task: result.task };
  }

  private assertDueDate(date: string, today: string) {
    const issue = maintenanceDueDateIssue(date, today);
    if (issue === 'DATE_TOO_OLD') {
      throw DomainError.validation('dueDate is too far in the past', { field: 'dueDate' });
    }
    if (issue === 'DATE_TOO_FAR') {
      throw DomainError.validation('dueDate is too far in the future', { field: 'dueDate' });
    }
  }

  private async resolveRepairsCategory(
    householdId: string,
    categoryId: string | undefined,
    tx: TxClient,
  ): Promise<string> {
    if (categoryId) {
      await this.refs.assertCategoryUsable(householdId, categoryId, tx);
      return categoryId;
    }
    const repairs = await this.categories.findBySystemKey(householdId, 'REPAIRS', tx);
    if (!repairs || !repairs.isActive || repairs.archivedAt) {
      throw new DomainError(
        ErrorCodes.CATEGORY_REQUIRED,
        'Repairs category is unavailable; provide categoryId',
        422,
        { field: 'categoryId' },
      );
    }
    return repairs.id;
  }
}
