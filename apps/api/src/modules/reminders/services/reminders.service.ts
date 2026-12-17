import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import {
  type CreateReminderInput,
  ErrorCodes,
  MAX_ACTIVE_CUSTOM_REMINDERS_PER_MEMBER,
  type ReminderListQuery,
  type UpdateReminderInput,
} from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { ClockService } from '../../../common/clock/clock.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { type TxClient, UnitOfWork } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { HouseholdsRepository } from '../../households/repositories/households.repository';
import {
  assertFireAtValid,
  customOccurrenceTimes,
} from '../domain/custom-occurrences';
import { toReminderDto } from '../mappers/reminder.mapper';
import { ReminderOccurrencesRepository } from '../repositories/reminder-occurrences.repository';
import { RemindersRepository } from '../repositories/reminders.repository';
import { ReminderSyncService } from './reminder-sync.service';

@Injectable()
export class RemindersService {
  constructor(
    private readonly reminders: RemindersRepository,
    private readonly occurrences: ReminderOccurrencesRepository,
    private readonly sync: ReminderSyncService,
    private readonly households: HouseholdsRepository,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  async list(ctx: HouseholdContext, query: ReminderListQuery) {
    await this.sync.syncHousehold(ctx.householdId, ctx.today);

    const rows = await this.reminders.list(ctx.householdId, {
      from: query.from ? new Date(`${query.from}T00:00:00.000Z`) : undefined,
      to: query.to ? new Date(`${query.to}T23:59:59.999Z`) : undefined,
      type: query.type,
    });

    const customCount = await this.reminders.countActiveCustomForMember(
      ctx.householdId,
      ctx.memberId,
    );

    return {
      data: rows.map(toReminderDto),
      meta: {
        customCount,
        customLimit: MAX_ACTIVE_CUSTOM_REMINDERS_PER_MEMBER,
      },
    };
  }

  async get(ctx: HouseholdContext, reminderId: string) {
    const row = await this.reminders.findById(ctx.householdId, reminderId);
    if (!row) throw DomainError.notFound();
    return toReminderDto(row);
  }

  async create(ctx: HouseholdContext, body: CreateReminderInput) {
    return this.uow.run(async (tx) => {
      const count = await this.reminders.countActiveCustomForMember(
        ctx.householdId,
        ctx.memberId,
        tx,
      );
      if (count >= MAX_ACTIVE_CUSTOM_REMINDERS_PER_MEMBER) {
        throw DomainError.conflict(
          ErrorCodes.REMINDER_LIMIT_REACHED,
          `At most ${MAX_ACTIVE_CUSTOM_REMINDERS_PER_MEMBER} active custom reminders`,
          { customCount: count, customLimit: MAX_ACTIVE_CUSTOM_REMINDERS_PER_MEMBER },
        );
      }

      const fireAt = new Date(body.fireAt);
      const fireIssue = assertFireAtValid(fireAt, this.clock.now());
      if (fireIssue) {
        throw new DomainError(ErrorCodes.FIRE_TIME_INVALID, 'fireAt is out of range', 422, {
          field: 'fireAt',
        });
      }

      const audience = body.audience ?? 'HOUSEHOLD';
      let targetMemberId: string | null = body.targetMemberId ?? null;
      if (audience === 'MEMBER') {
        targetMemberId = targetMemberId ?? ctx.memberId;
        if (ctx.role === 'MEMBER' && targetMemberId !== ctx.memberId) {
          throw DomainError.forbidden();
        }
        const member = await this.households.findMember(ctx.householdId, targetMemberId, tx);
        if (!member || member.status !== 'ACTIVE') {
          throw new DomainError(ErrorCodes.INVALID_REFERENCE, 'Invalid target member', 422, {
            field: 'targetMemberId',
          });
        }
      } else {
        targetMemberId = null;
      }

      const id = uuidv7();
      const created = await this.reminders.create(
        {
          id,
          householdId: ctx.householdId,
          type: 'CUSTOM',
          title: body.title,
          body: body.body ?? null,
          audience,
          targetMemberId,
          fireAt,
          recurrenceUnit: body.recurrence?.unit ?? null,
          recurrenceEvery: body.recurrence?.every ?? null,
          nextFireAt: fireAt,
          createdByMemberId: ctx.memberId,
        },
        tx,
      );

      await this.seedOccurrences(
        ctx.householdId,
        id,
        fireAt,
        body.recurrence ? { unit: body.recurrence.unit, every: body.recurrence.every } : null,
        ctx.today,
        tx,
      );

      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'REMINDER_CREATED',
          entityType: 'reminder',
          entityId: id,
          after: { title: body.title, fireAt: fireAt.toISOString(), audience },
        },
        tx,
      );

      return toReminderDto(created);
    });
  }

  async update(ctx: HouseholdContext, reminderId: string, body: UpdateReminderInput) {
    return this.uow.run(async (tx) => {
      const existing = await this.reminders.findById(ctx.householdId, reminderId, tx);
      if (!existing) throw DomainError.notFound();
      if (existing.type !== 'CUSTOM') {
        throw DomainError.conflict(ErrorCodes.SYSTEM_REMINDER, 'System reminders cannot be edited');
      }
      if (existing.status === 'CANCELLED') {
        throw DomainError.conflict(ErrorCodes.ALREADY_CANCELLED, 'Reminder is cancelled');
      }
      if (ctx.role === 'MEMBER' && existing.createdByMemberId !== ctx.memberId) {
        throw DomainError.forbidden();
      }

      const fireAt = body.fireAt ? new Date(body.fireAt) : existing.fireAt;
      if (body.fireAt) {
        const fireIssue = assertFireAtValid(fireAt, this.clock.now());
        if (fireIssue) {
          throw new DomainError(ErrorCodes.FIRE_TIME_INVALID, 'fireAt is out of range', 422, {
            field: 'fireAt',
          });
        }
      }

      let audience = body.audience ?? existing.audience;
      let targetMemberId =
        body.targetMemberId !== undefined ? body.targetMemberId : existing.targetMemberId;

      if (audience === 'MEMBER') {
        targetMemberId = targetMemberId ?? ctx.memberId;
        if (ctx.role === 'MEMBER' && targetMemberId !== ctx.memberId) {
          throw DomainError.forbidden();
        }
        if (targetMemberId) {
          const member = await this.households.findMember(ctx.householdId, targetMemberId, tx);
          if (!member || member.status !== 'ACTIVE') {
            throw new DomainError(ErrorCodes.INVALID_REFERENCE, 'Invalid target member', 422, {
              field: 'targetMemberId',
            });
          }
        }
      } else {
        targetMemberId = null;
      }

      let recurrenceUnit = existing.recurrenceUnit;
      let recurrenceEvery = existing.recurrenceEvery;
      if (body.recurrence === null) {
        recurrenceUnit = null;
        recurrenceEvery = null;
      } else if (body.recurrence) {
        recurrenceUnit = body.recurrence.unit;
        recurrenceEvery = body.recurrence.every;
      }

      const updated = await this.reminders.updateCustom(
        reminderId,
        {
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.body !== undefined ? { body: body.body } : {}),
          fireAt,
          nextFireAt: fireAt,
          audience,
          targetMemberId,
          recurrenceUnit,
          recurrenceEvery,
        },
        tx,
      );

      // Regenerate future pending occurrences
      await this.occurrences.cancelPendingForReminder(reminderId, tx);
      await this.seedOccurrences(
        ctx.householdId,
        reminderId,
        fireAt,
        recurrenceUnit && recurrenceEvery != null
          ? { unit: recurrenceUnit, every: recurrenceEvery }
          : null,
        ctx.today,
        tx,
      );

      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'REMINDER_UPDATED',
          entityType: 'reminder',
          entityId: reminderId,
          after: body,
        },
        tx,
      );

      return toReminderDto(updated);
    });
  }

  async cancel(ctx: HouseholdContext, reminderId: string) {
    return this.uow.run(async (tx) => {
      const existing = await this.reminders.findById(ctx.householdId, reminderId, tx);
      if (!existing) throw DomainError.notFound();
      if (existing.type !== 'CUSTOM') {
        throw DomainError.conflict(
          ErrorCodes.SYSTEM_REMINDER,
          'System reminders cannot be cancelled',
        );
      }
      if (existing.status === 'CANCELLED') {
        throw DomainError.conflict(ErrorCodes.ALREADY_CANCELLED, 'Reminder is already cancelled');
      }
      if (ctx.role === 'MEMBER' && existing.createdByMemberId !== ctx.memberId) {
        throw DomainError.forbidden();
      }

      const cancelled = await this.reminders.cancel(reminderId, tx);
      await this.occurrences.cancelPendingForReminder(reminderId, tx);

      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'REMINDER_CANCELLED',
          entityType: 'reminder',
          entityId: reminderId,
          before: { status: existing.status },
          after: { status: 'CANCELLED' },
        },
        tx,
      );

      return toReminderDto(cancelled);
    });
  }

  private async seedOccurrences(
    householdId: string,
    reminderId: string,
    fireAt: Date,
    recurrence: { unit: import('@gharmanager/shared').MaintenanceRecurrenceUnit; every: number } | null,
    today: string,
    tx: TxClient,
  ) {
    const times = customOccurrenceTimes(fireAt, recurrence, today);
    for (const scheduledFor of times) {
      await this.occurrences.upsert(
        {
          id: uuidv7(),
          householdId,
          reminderId,
          scheduledFor,
        },
        tx,
      );
    }
  }
}
