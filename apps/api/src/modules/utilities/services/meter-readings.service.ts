import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import {
  type CreateMeterReadingInput,
  ErrorCodes,
  type MeterReadingListQuery,
  type UpdateMeterReadingInput,
} from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { isUniqueViolation } from '../../../common/db/prisma-errors';
import { type TxClient, UnitOfWork } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { fromDbDate } from '../../expenses/domain/expense-date';
import { compareScaled } from '../domain/decimal';
import { type ReadingPoint, readingSequenceConflict } from '../domain/meter-sequence';
import { toReadingDto, toReadingPoint } from '../mappers/utility.mapper';
import { type MeterReadingRow, MeterReadingsRepository } from '../repositories/meter-readings.repository';
import {
  type AccountWithRelations,
  UtilityAccountsRepository,
} from '../repositories/utility-accounts.repository';

/** MTR-01 returns a bounded list, not a page. */
const MAX_READINGS_LISTED = 1000;

export type ReadingInput = {
  readingDate: string;
  readingValue: string;
  isReset: boolean;
  notes: string | null;
};

function outOfSequence(conflict: { side: 'previous' | 'next'; reading: ReadingPoint }) {
  return new DomainError(
    ErrorCodes.READING_OUT_OF_SEQUENCE,
    'Reading is out of sequence with its neighbours',
    422,
    { side: conflict.side, conflictingReading: conflict.reading },
  );
}

function readingExists(existing: MeterReadingRow) {
  return DomainError.conflict(ErrorCodes.READING_EXISTS, 'A reading already exists for this date', {
    existingReadingId: existing.id,
    existing: toReadingPoint(existing),
  });
}

function dateInFuture(today: string) {
  return new DomainError(ErrorCodes.DATE_IN_FUTURE, 'Reading date is in the future', 422, {
    field: 'readingDate',
    today,
  });
}

@Injectable()
export class MeterReadingsService {
  constructor(
    private readonly readings: MeterReadingsRepository,
    private readonly accounts: UtilityAccountsRepository,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
  ) {}

  /** MTR-01 */
  async list(ctx: HouseholdContext, query: MeterReadingListQuery) {
    const account = await this.accounts.findById(ctx.householdId, query.accountId);
    if (!account) throw DomainError.notFound();

    const rows = await this.readings.list(ctx.householdId, account.id, query, MAX_READINGS_LISTED);
    const first = rows[0];
    let previous = first
      ? await this.readings.findPrevious(ctx.householdId, account.id, fromDbDate(first.readingDate))
      : null;
    const data = rows.map((r) => {
      const dto = toReadingDto(r, account.unit, previous);
      previous = r;
      return dto;
    });
    return { data };
  }

  /** MTR-02 */
  async create(ctx: HouseholdContext, body: CreateMeterReadingInput) {
    return this.uow.run(async (tx) => {
      const account = await this.lockUsableAccount(ctx, body.utilityAccountId, tx);
      const { reading, previous } = await this.insertValidated(
        ctx,
        account,
        {
          readingDate: body.readingDate,
          readingValue: body.readingValue,
          isReset: body.isReset ?? false,
          notes: body.notes ?? null,
        },
        null,
        tx,
      );
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'METER_READING_CREATED',
          entityType: 'meter_reading',
          entityId: reading.id,
          after: { utilityAccountId: account.id, ...toReadingPoint(reading) },
        },
        tx,
      );
      return toReadingDto(reading, account.unit, previous);
    });
  }

  /**
   * BR-UTL-11 insert shared with BILL-02. The caller must hold the account row lock so
   * neighbour checks and the insert see a stable sequence.
   */
  async insertValidated(
    ctx: HouseholdContext,
    account: { id: string },
    input: ReadingInput,
    utilityBillId: string | null,
    tx: TxClient,
  ): Promise<{ reading: MeterReadingRow; previous: MeterReadingRow | null }> {
    if (input.readingDate > ctx.today) throw dateInFuture(ctx.today);

    const existing = await this.readings.findByDate(ctx.householdId, account.id, input.readingDate, tx);
    if (existing) throw readingExists(existing);

    const [previous, next] = await Promise.all([
      this.readings.findPrevious(ctx.householdId, account.id, input.readingDate, undefined, tx),
      this.readings.findNext(ctx.householdId, account.id, input.readingDate, undefined, tx),
    ]);
    const conflict = readingSequenceConflict(
      input,
      previous ? toReadingPoint(previous) : null,
      next ? toReadingPoint(next) : null,
    );
    if (conflict) throw outOfSequence(conflict);

    try {
      const reading = await this.readings.create(
        {
          id: uuidv7(),
          householdId: ctx.householdId,
          utilityAccountId: account.id,
          utilityBillId,
          recordedByMemberId: ctx.memberId,
          ...input,
        },
        tx,
      );
      return { reading, previous };
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw DomainError.conflict(ErrorCodes.READING_EXISTS, 'A reading already exists for this date');
      }
      throw err;
    }
  }

  /** MTR-03 (PATCH): creator, ADMIN, OWNER. */
  async update(ctx: HouseholdContext, readingId: string, body: UpdateMeterReadingInput) {
    return this.uow.run(async (tx) => {
      const { account, reading } = await this.lockReadingForChange(ctx, readingId, tx);
      const before = { ...toReadingPoint(reading), notes: reading.notes };
      const next = {
        readingDate: body.readingDate ?? before.readingDate,
        readingValue: body.readingValue ?? before.readingValue,
        isReset: body.isReset ?? before.isReset,
        notes: body.notes !== undefined ? body.notes : before.notes,
      };
      const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) =>
        k === 'readingValue'
          ? compareScaled(next.readingValue, before.readingValue, 3) !== 0
          : next[k] !== before[k],
      );
      if (changed.length === 0) throw new DomainError(ErrorCodes.NO_CHANGES, 'No changes', 422);

      if (next.readingDate > ctx.today) throw dateInFuture(ctx.today);
      const dateChanged = next.readingDate !== before.readingDate;
      if (dateChanged) {
        const clash = await this.readings.findByDate(ctx.householdId, account.id, next.readingDate, tx);
        if (clash) throw readingExists(clash);
      }

      const [newPrev, newNext] = await Promise.all([
        this.readings.findPrevious(ctx.householdId, account.id, next.readingDate, readingId, tx),
        this.readings.findNext(ctx.householdId, account.id, next.readingDate, readingId, tx),
      ]);
      const conflict = readingSequenceConflict(
        next,
        newPrev ? toReadingPoint(newPrev) : null,
        newNext ? toReadingPoint(newNext) : null,
      );
      if (conflict) throw outOfSequence(conflict);
      if (dateChanged) await this.assertGapCloses(ctx, account.id, reading, next.readingDate, tx);

      const updated = await this.readings.update(
        readingId,
        Object.fromEntries(changed.map((k) => [k, next[k]])),
        tx,
      );
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'METER_READING_UPDATED',
          entityType: 'meter_reading',
          entityId: readingId,
          before: Object.fromEntries(changed.map((k) => [k, before[k]])),
          after: Object.fromEntries(changed.map((k) => [k, next[k]])),
        },
        tx,
      );
      const previous = await this.readings.findPrevious(
        ctx.householdId,
        account.id,
        next.readingDate,
        undefined,
        tx,
      );
      return toReadingDto(updated, account.unit, previous);
    });
  }

  /** MTR-03 (DELETE): removal must leave the neighbours in order. */
  async remove(ctx: HouseholdContext, readingId: string): Promise<void> {
    await this.uow.run(async (tx) => {
      const { account, reading } = await this.lockReadingForChange(ctx, readingId, tx);
      await this.assertGapCloses(ctx, account.id, reading, null, tx);
      await this.readings.delete(readingId, tx);
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'METER_READING_DELETED',
          entityType: 'meter_reading',
          entityId: readingId,
          before: { utilityAccountId: account.id, ...toReadingPoint(reading) },
        },
        tx,
      );
    });
  }

  /** Body references to a missing account are 422; archived accounts take no new data. */
  async lockUsableAccount(
    ctx: HouseholdContext,
    accountId: string,
    tx: TxClient,
  ): Promise<AccountWithRelations> {
    const locked = await this.accounts.lockForUpdate(ctx.householdId, accountId, tx);
    const account = locked ? await this.accounts.findById(ctx.householdId, accountId, tx) : null;
    if (!account) {
      throw new DomainError(ErrorCodes.INVALID_REFERENCE, 'Invalid reference', 422, {
        field: 'utilityAccountId',
      });
    }
    if (account.archivedAt || !account.isActive) {
      throw new DomainError(ErrorCodes.ACCOUNT_INACTIVE, 'Utility account is archived', 422, {
        field: 'utilityAccountId',
      });
    }
    return account;
  }

  private async lockReadingForChange(ctx: HouseholdContext, readingId: string, tx: TxClient) {
    const found = await this.readings.findById(ctx.householdId, readingId, tx);
    if (!found) throw DomainError.notFound();
    if (ctx.role === 'MEMBER' && found.recordedByMemberId !== ctx.memberId) {
      throw DomainError.forbidden();
    }
    await this.accounts.lockForUpdate(ctx.householdId, found.utilityAccountId, tx);
    const [reading, account] = await Promise.all([
      this.readings.findById(ctx.householdId, readingId, tx),
      this.accounts.findById(ctx.householdId, found.utilityAccountId, tx),
    ]);
    if (!reading || !account) throw DomainError.notFound();
    return { account, reading };
  }

  /**
   * When a reading leaves its slot (moved past a neighbour, or deleted), its old neighbours
   * become adjacent and must still be in order.
   */
  private async assertGapCloses(
    ctx: HouseholdContext,
    accountId: string,
    reading: MeterReadingRow,
    newDate: string | null,
    tx: TxClient,
  ) {
    const oldDate = fromDbDate(reading.readingDate);
    const [oldPrev, oldNext] = await Promise.all([
      this.readings.findPrevious(ctx.householdId, accountId, oldDate, reading.id, tx),
      this.readings.findNext(ctx.householdId, accountId, oldDate, reading.id, tx),
    ]);
    if (!oldPrev || !oldNext) return;
    const prevPoint = toReadingPoint(oldPrev);
    const nextPoint = toReadingPoint(oldNext);
    const leftSlot =
      newDate === null || newDate < prevPoint.readingDate || newDate > nextPoint.readingDate;
    if (!leftSlot) return;
    if (readingSequenceConflict(nextPoint, prevPoint, null)) {
      throw outOfSequence({ side: 'next', reading: nextPoint });
    }
  }
}
