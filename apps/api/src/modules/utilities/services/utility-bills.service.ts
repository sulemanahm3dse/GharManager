import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import {
  type BillListQuery,
  type CreateUtilityBillInput,
  ErrorCodes,
  type UpdateUtilityBillInput,
  compareMoney,
} from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { ClockService } from '../../../common/clock/clock.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { isUniqueViolation } from '../../../common/db/prisma-errors';
import { type DbClient, type TxClient, UnitOfWork } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { fromDbDate } from '../../expenses/domain/expense-date';
import { formatMoney } from '../../expenses/mappers/expense.mapper';
import {
  type BillShape,
  MAX_DUPLICATE_CANDIDATES,
  billShapeIssue,
  softDuplicateDueWindow,
} from '../domain/bill-rules';
import { type PaymentFact, computeBillStatus } from '../domain/bill-status';
import { decodeDateCursor, encodeDateCursor } from '../domain/date-cursor';
import { compareScaled } from '../domain/decimal';
import { type BillMeasure, type HighBillResult, HIGH_BILL_LOOKBACK, isUnusuallyHigh } from '../domain/high-bill';
import { payableAsOf } from '../domain/payable';
import {
  type BillSnapshot,
  formatUnits,
  toBillDto,
  toBillSnapshot,
  toHighBillDto,
  toPaymentDto,
  toReadingDto,
} from '../mappers/utility.mapper';
import { UtilityAccountsRepository } from '../repositories/utility-accounts.repository';
import {
  type BillUpdateData,
  type BillWithAccount,
  type FlagInput,
  UtilityBillsRepository,
} from '../repositories/utility-bills.repository';
import { UtilityPaymentsRepository } from '../repositories/utility-payments.repository';
import { MeterReadingsService } from './meter-readings.service';

type EditableField = keyof BillSnapshot;

const SOFT_DUPLICATE_FIELDS: EditableField[] = [
  'billingPeriodStart',
  'billingPeriodEnd',
  'billReference',
  'amountDue',
  'dueDate',
];
const FLAG_FIELDS: EditableField[] = ['amountDue', 'unitsConsumed', 'billingPeriodEnd'];

function duplicateBill(existingBillId?: string) {
  return DomainError.conflict(ErrorCodes.DUPLICATE_BILL, 'A bill for this period already exists', {
    ...(existingBillId ? { existingBillId } : {}),
  });
}

function measure(row: FlagInput): BillMeasure {
  return { amountDue: formatMoney(row.amountDue), unitsConsumed: formatUnits(row.unitsConsumed) };
}

function sameValue(field: EditableField, a: unknown, b: unknown): boolean {
  if (field === 'unitsConsumed' && typeof a === 'string' && typeof b === 'string') {
    return compareScaled(a, b, 3) === 0;
  }
  if (field === 'lineItems') return JSON.stringify(a) === JSON.stringify(b);
  return a === b;
}

@Injectable()
export class UtilityBillsService {
  constructor(
    private readonly bills: UtilityBillsRepository,
    private readonly payments: UtilityPaymentsRepository,
    private readonly accounts: UtilityAccountsRepository,
    private readonly readings: MeterReadingsService,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  /** BILL-01 */
  async list(ctx: HouseholdContext, query: BillListQuery) {
    const cursor = query.cursor ? decodeDateCursor(query.cursor) : null;
    if (query.cursor && !cursor) throw DomainError.validation('Invalid cursor', { field: 'cursor' });

    const rows = await this.bills.list(ctx.householdId, query, ctx.today, cursor, query.limit + 1);
    const hasMore = rows.length > query.limit;
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
      data: page.map((b) => toBillDto(b, ctx.today)),
      page: {
        nextCursor: hasMore && last ? encodeDateCursor({ date: fromDbDate(last.dueDate), id: last.id }) : null,
        hasMore,
      },
    };
  }

  /** BILL-03: payments plus the high-bill explanation computed on read. */
  async get(ctx: HouseholdContext, billId: string) {
    const bill = await this.findOr404(ctx.householdId, billId);
    const [payments, highBill] = await Promise.all([
      this.payments.listForBill(ctx.householdId, billId, false),
      this.explainHighBill(ctx.householdId, bill),
    ]);
    return {
      ...toBillDto(bill, ctx.today),
      payments: payments.map(toPaymentDto),
      highBill: highBill ? toHighBillDto(highBill) : null,
    };
  }

  /** BILL-02, doc 06 section 5. No expense is created (BR-UTL-6). */
  async create(ctx: HouseholdContext, body: CreateUtilityBillInput) {
    const shape: BillShape = { ...body, amountDueLate: body.amountDueLate ?? null };
    this.assertShape(shape);

    return this.uow.run(async (tx) => {
      const account = await this.readings.lockUsableAccount(ctx, body.utilityAccountId, tx);

      const samePeriod = await this.bills.findSamePeriod(
        ctx.householdId,
        account.id,
        body.billingPeriodStart,
        body.billingPeriodEnd,
        undefined,
        tx,
      );
      if (samePeriod) throw duplicateBill(samePeriod.id);
      if (!body.confirmPossibleDuplicate) {
        await this.assertNoSoftDuplicates(ctx, account.id, shape, body.billReference ?? null, undefined, tx);
      }

      const id = uuidv7();
      const state = computeBillStatus(shape, []);
      try {
        await this.bills.create(
          {
            id,
            householdId: ctx.householdId,
            utilityAccountId: account.id,
            billingPeriodStart: body.billingPeriodStart,
            billingPeriodEnd: body.billingPeriodEnd,
            issueDate: body.issueDate ?? null,
            dueDate: body.dueDate,
            amountDue: body.amountDue,
            amountDueLate: body.amountDueLate ?? null,
            unitsConsumed: body.unitsConsumed ?? null,
            billReference: body.billReference ?? null,
            lineItems: body.lineItems ?? [],
            paidAmount: state.paidAmount,
            status: state.status,
            isUnusuallyHigh: false,
            enteredByMemberId: ctx.memberId,
          },
          tx,
        );
      } catch (err) {
        if (isUniqueViolation(err)) throw duplicateBill();
        throw err;
      }

      const reading = body.meterReading
        ? await this.readings.insertValidated(ctx, account, { ...body.meterReading, notes: null }, id, tx)
        : null;

      const flags = await this.recomputeFlags(ctx.householdId, account.id, body.billingPeriodEnd, tx);
      const created = await this.findOr404(ctx.householdId, id, tx);
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'BILL_CREATED',
          entityType: 'utility_bill',
          entityId: id,
          after: { ...toBillSnapshot(created), status: created.status },
        },
        tx,
      );
      const highBill = flags.get(id);
      return {
        ...toBillDto(created, ctx.today),
        highBill: highBill?.isUnusuallyHigh ? toHighBillDto(highBill) : null,
        meterReading: reading ? toReadingDto(reading.reading, account.unit, reading.previous) : null,
      };
    });
  }

  /** BILL-04: creator while OPEN, or ADMIN/OWNER; BR-UTL-7 keeps payable at or above paid. */
  async update(ctx: HouseholdContext, billId: string, body: UpdateUtilityBillInput) {
    return this.uow.run(async (tx) => {
      const existing = await this.lockBill(ctx.householdId, billId, tx);
      if (ctx.role === 'MEMBER' && (existing.enteredByMemberId !== ctx.memberId || existing.status !== 'OPEN')) {
        throw DomainError.forbidden();
      }
      if (existing.status === 'VOID') throw DomainError.conflict(ErrorCodes.BILL_VOID, 'Bill is void');
      if (new Date(body.updatedAt).getTime() !== existing.updatedAt.getTime()) {
        throw DomainError.conflict(ErrorCodes.STALE_WRITE, 'Bill was changed by someone else', {
          updatedAt: existing.updatedAt.toISOString(),
        });
      }
      await this.accounts.lockForUpdate(ctx.householdId, existing.utilityAccountId, tx);

      const before = toBillSnapshot(existing);
      const { updatedAt: _updatedAt, confirmPossibleDuplicate, ...patch } = body;
      const next: BillSnapshot = { ...before };
      for (const [key, value] of Object.entries(patch) as [EditableField, unknown][]) {
        if (value !== undefined) (next as Record<EditableField, unknown>)[key] = value;
      }
      const changed = (Object.keys(next) as EditableField[]).filter(
        (k) => !sameValue(k, next[k], before[k]),
      );
      if (changed.length === 0) throw new DomainError(ErrorCodes.NO_CHANGES, 'No changes', 422);
      this.assertShape(next);

      const active = await this.payments.listForBill(ctx.householdId, billId, true, tx);
      const facts: PaymentFact[] = active.map((p) => ({
        amount: formatMoney(p.amount),
        paymentDate: fromDbDate(p.paymentDate),
      }));
      const state = computeBillStatus(next, facts);
      if (facts.length > 0) {
        const latest = facts.reduce((m, p) => (p.paymentDate > m ? p.paymentDate : m), facts[0]!.paymentDate);
        const payable = payableAsOf(next, latest);
        if (compareMoney(state.paidAmount, payable) > 0) {
          throw new DomainError(ErrorCodes.PAYABLE_BELOW_PAID, 'Payable amount would fall below paid', 422, {
            paidAmount: state.paidAmount,
            payable,
          });
        }
      }

      if (changed.includes('billingPeriodStart') || changed.includes('billingPeriodEnd')) {
        const samePeriod = await this.bills.findSamePeriod(
          ctx.householdId,
          existing.utilityAccountId,
          next.billingPeriodStart,
          next.billingPeriodEnd,
          billId,
          tx,
        );
        if (samePeriod) throw duplicateBill(samePeriod.id);
      }
      if (!confirmPossibleDuplicate && changed.some((k) => SOFT_DUPLICATE_FIELDS.includes(k))) {
        await this.assertNoSoftDuplicates(ctx, existing.utilityAccountId, next, next.billReference, billId, tx);
      }

      const data = Object.fromEntries(changed.map((k) => [k, next[k]])) as BillUpdateData;
      if (state.paidAmount !== formatMoney(existing.paidAmount)) data.paidAmount = state.paidAmount;
      if (state.status !== existing.status) data.status = state.status;
      try {
        await this.bills.update(billId, data, tx);
      } catch (err) {
        if (isUniqueViolation(err)) throw duplicateBill();
        throw err;
      }

      let highBill: HighBillResult | undefined;
      if (changed.some((k) => FLAG_FIELDS.includes(k))) {
        const from = next.billingPeriodEnd < before.billingPeriodEnd ? next.billingPeriodEnd : before.billingPeriodEnd;
        highBill = (await this.recomputeFlags(ctx.householdId, existing.utilityAccountId, from, tx)).get(billId);
      }
      const updated = await this.findOr404(ctx.householdId, billId, tx);
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'BILL_UPDATED',
          entityType: 'utility_bill',
          entityId: billId,
          before: {
            ...Object.fromEntries(changed.map((k) => [k, before[k]])),
            ...(data.status ? { status: existing.status } : {}),
          },
          after: {
            ...Object.fromEntries(changed.map((k) => [k, next[k]])),
            ...(data.status ? { status: data.status } : {}),
          },
        },
        tx,
      );
      return {
        ...toBillDto(updated, ctx.today),
        highBill: highBill?.isUnusuallyHigh ? toHighBillDto(highBill) : null,
      };
    });
  }

  /** BILL-05, BR-UTL-8 */
  async void(ctx: HouseholdContext, billId: string, reason: string) {
    return this.uow.run(async (tx) => {
      const existing = await this.lockBill(ctx.householdId, billId, tx);
      if (existing.status === 'VOID') throw DomainError.conflict(ErrorCodes.ALREADY_VOID, 'Bill is already void');
      const active = await this.payments.listForBill(ctx.householdId, billId, true, tx);
      if (active.length > 0) {
        throw DomainError.conflict(ErrorCodes.BILL_HAS_PAYMENTS, 'Void the payments first', {
          activePayments: active.length,
        });
      }
      await this.accounts.lockForUpdate(ctx.householdId, existing.utilityAccountId, tx);

      const voided = await this.bills.markVoid(
        billId,
        { voidedAt: this.clock.now(), voidedByMemberId: ctx.memberId, voidReason: reason },
        tx,
      );
      await this.recomputeFlags(
        ctx.householdId,
        existing.utilityAccountId,
        fromDbDate(existing.billingPeriodEnd),
        tx,
      );
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'BILL_VOIDED',
          entityType: 'utility_bill',
          entityId: billId,
          before: { status: existing.status },
          after: { status: 'VOID', reason },
        },
        tx,
      );
      return toBillDto(voided, ctx.today);
    });
  }

  /** BILL-06: the bill's own entries plus those of its payments. */
  async history(ctx: HouseholdContext, billId: string) {
    await this.findOr404(ctx.householdId, billId);
    const payments = await this.payments.listForBill(ctx.householdId, billId, false);
    const rows = await this.bills.listHistory(
      ctx.householdId,
      billId,
      payments.map((p) => p.id),
    );
    return {
      data: rows.map((r) => ({
        at: r.createdAt.toISOString(),
        actor: r.actor ? { userId: r.actor.id, fullName: r.actor.fullName } : null,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        before: r.before,
        after: r.after,
      })),
    };
  }

  private async findOr404(householdId: string, billId: string, db?: DbClient): Promise<BillWithAccount> {
    const bill = await this.bills.findById(householdId, billId, db);
    if (!bill) throw DomainError.notFound();
    return bill;
  }

  private async lockBill(householdId: string, billId: string, tx: TxClient): Promise<BillWithAccount> {
    if (!(await this.bills.lockForUpdate(householdId, billId, tx))) throw DomainError.notFound();
    return this.findOr404(householdId, billId, tx);
  }

  private assertShape(shape: BillShape) {
    const issue = billShapeIssue(shape);
    if (issue) throw DomainError.validation(issue.message, { field: issue.field });
  }

  private async assertNoSoftDuplicates(
    ctx: HouseholdContext,
    accountId: string,
    shape: BillShape,
    billReference: string | null,
    excludeId: string | undefined,
    tx: TxClient,
  ) {
    const window = softDuplicateDueWindow(shape.dueDate);
    const candidates = await this.bills.findSoftDuplicates(
      ctx.householdId,
      accountId,
      { billReference, amountDue: shape.amountDue, dueFrom: window.from, dueTo: window.to },
      excludeId,
      MAX_DUPLICATE_CANDIDATES,
      tx,
    );
    if (candidates.length > 0) {
      throw DomainError.conflict(ErrorCodes.POSSIBLE_DUPLICATE_BILL, 'A similar bill already exists', {
        candidates: candidates.map((c) => toBillDto(c, ctx.today)),
      });
    }
  }

  /**
   * BR-UTL-9: recompute stored flags for every non-void bill of the account whose period ends
   * on or after `fromPeriodEnd`. Bills per account are few, so the full list is cheap.
   */
  private async recomputeFlags(
    householdId: string,
    accountId: string,
    fromPeriodEnd: string,
    tx: TxClient,
  ): Promise<Map<string, HighBillResult>> {
    const rows = await this.bills.listFlagInputs(householdId, accountId, tx);
    const results = new Map<string, HighBillResult>();
    for (const [index, row] of rows.entries()) {
      const end = fromDbDate(row.billingPeriodEnd);
      if (end < fromPeriodEnd) continue;
      const result = isUnusuallyHigh(measure(row), this.previousOf(rows, index, end));
      results.set(row.id, result);
      if (result.isUnusuallyHigh !== row.isUnusuallyHigh) {
        await this.bills.setFlag(row.id, result.isUnusuallyHigh, tx);
      }
    }
    return results;
  }

  private previousOf(rows: FlagInput[], index: number, end: string): BillMeasure[] {
    return rows
      .slice(0, index)
      .filter((p) => fromDbDate(p.billingPeriodEnd) < end)
      .slice(-HIGH_BILL_LOOKBACK)
      .map(measure);
  }

  private async explainHighBill(householdId: string, bill: BillWithAccount): Promise<HighBillResult | null> {
    if (!bill.isUnusuallyHigh || bill.status === 'VOID') return null;
    const rows = await this.bills.listFlagInputs(householdId, bill.utilityAccountId);
    const index = rows.findIndex((r) => r.id === bill.id);
    if (index < 0) return null;
    const end = fromDbDate(bill.billingPeriodEnd);
    return isUnusuallyHigh(
      { amountDue: formatMoney(bill.amountDue), unitsConsumed: formatUnits(bill.unitsConsumed) },
      this.previousOf(rows, index, end),
    );
  }
}