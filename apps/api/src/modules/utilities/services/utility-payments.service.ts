import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import {
  type CreateUtilityPaymentInput,
  ErrorCodes,
  type PaymentListQuery,
} from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { ClockService } from '../../../common/clock/clock.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { isUniqueViolation } from '../../../common/db/prisma-errors';
import { type TxClient, UnitOfWork } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { IdempotencyService } from '../../../common/idempotency/idempotency.service';
import { expenseAmountIssue } from '../../expenses/domain/expense-amount';
import { fromDbDate } from '../../expenses/domain/expense-date';
import { formatMoney, toExpenseSnapshot } from '../../expenses/mappers/expense.mapper';
import { ExpensesRepository } from '../../expenses/repositories/expenses.repository';
import { BudgetAlertService } from '../../notifications/services/budget-alert.service';
import { ReferenceChecksService } from '../../recurring/services/reference-checks.service';
import { linkedExpenseDescription, paymentDateIssue } from '../domain/bill-rules';
import { type PaymentFact, computeBillStatus } from '../domain/bill-status';
import { decodeDateCursor, encodeDateCursor } from '../domain/date-cursor';
import { isOverpayment, maxAllowedPayment } from '../domain/payable';
import { billTerms, providerLabel, toBillDto, toPaymentDto } from '../mappers/utility.mapper';
import { type BillWithAccount, UtilityBillsRepository } from '../repositories/utility-bills.repository';
import { UtilityPaymentsRepository } from '../repositories/utility-payments.repository';

const RECORD_ROUTE = 'POST /households/:id/utility-bills/:billId/payments';

@Injectable()
export class UtilityPaymentsService {
  constructor(
    private readonly payments: UtilityPaymentsRepository,
    private readonly bills: UtilityBillsRepository,
    private readonly expenses: ExpensesRepository,
    private readonly refs: ReferenceChecksService,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly clock: ClockService,
    @Inject(forwardRef(() => BudgetAlertService))
    private readonly budgetAlerts: BudgetAlertService,
  ) {}

  /** PAY-02 */
  async list(ctx: HouseholdContext, query: PaymentListQuery) {
    const cursor = query.cursor ? decodeDateCursor(query.cursor) : null;
    if (query.cursor && !cursor) throw DomainError.validation('Invalid cursor', { field: 'cursor' });

    const rows = await this.payments.list(ctx.householdId, query, cursor, query.limit + 1);
    const hasMore = rows.length > query.limit;
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
      data: page.map(toPaymentDto),
      page: {
        nextCursor:
          hasMore && last ? encodeDateCursor({ date: fromDbDate(last.paymentDate), id: last.id }) : null,
        hasMore,
      },
    };
  }

  /**
   * PAY-01, BR-PAY-9: one transaction with the bill row locked, so concurrent payments
   * serialize and each is checked against the latest paid total (BR-PAY-13).
   */
  async record(
    ctx: HouseholdContext,
    billId: string,
    body: CreateUtilityPaymentInput,
    idempotencyKey?: string,
  ): Promise<{ body: unknown; replayed: boolean }> {
    if (!idempotencyKey) {
      throw new DomainError(ErrorCodes.IDEMPOTENCY_KEY_REQUIRED, 'Idempotency-Key required', 400);
    }
    const requestHash = this.idempotency.hashBody({ billId, ...body });

    try {
      const result = await this.uow.run(async (tx) => {
        const begin = await this.idempotency.begin(
          ctx.userId,
          RECORD_ROUTE,
          idempotencyKey,
          requestHash,
          ctx.householdId,
          tx,
        );
        if (begin !== 'proceed') return { body: begin.responseBody, replayed: true };

        const bill = await this.lockBill(ctx.householdId, billId, tx);
        if (bill.status === 'VOID') throw DomainError.conflict(ErrorCodes.BILL_VOID, 'Bill is void');
        if (bill.status === 'PAID') {
          throw DomainError.conflict(ErrorCodes.BILL_ALREADY_PAID, 'Bill is already paid');
        }

        const amountIssue = expenseAmountIssue(body.amount);
        if (amountIssue) throw new DomainError(amountIssue, 'Invalid amount', 422, { field: 'amount' });
        const dateIssue = paymentDateIssue(body.paymentDate, fromDbDate(bill.billingPeriodStart), ctx.today);
        if (dateIssue) {
          throw new DomainError(dateIssue, 'Invalid payment date', 422, {
            field: 'paymentDate',
            today: ctx.today,
          });
        }
        if (body.paymentMethodId) {
          await this.refs.assertPaymentMethodUsable(ctx.householdId, body.paymentMethodId, tx);
        }
        if (body.paidByMemberId) {
          await this.refs.assertActiveMember(ctx.householdId, body.paidByMemberId, tx);
        }

        const terms = billTerms(bill);
        const facts = await this.activeFacts(ctx.householdId, billId, tx);
        const { paidAmount } = computeBillStatus(terms, facts);
        if (isOverpayment(terms, paidAmount, body.amount, body.paymentDate)) {
          throw new DomainError(
            ErrorCodes.BILL_OVERPAYMENT,
            'Payment exceeds the amount payable on this date',
            422,
            { maxAllowedAmount: maxAllowedPayment(terms, paidAmount, body.paymentDate) },
          );
        }

        const expenseId = uuidv7();
        const paymentMethodId = body.paymentMethodId ?? null;
        const paidByMemberId = body.paidByMemberId ?? ctx.memberId;
        const expense = await this.expenses.create(
          {
            id: expenseId,
            householdId: ctx.householdId,
            categoryId: bill.account.expenseCategoryId,
            paymentMethodId,
            paidByMemberId,
            createdByMemberId: ctx.memberId,
            amount: body.amount,
            expenseDate: body.paymentDate,
            description: linkedExpenseDescription(
              providerLabel(bill.account),
              fromDbDate(bill.billingPeriodEnd),
            ),
            notes: null,
            sourceType: 'UTILITY_PAYMENT',
          },
          tx,
        );
        const paymentId = uuidv7();
        const payment = await this.payments.create(
          {
            id: paymentId,
            householdId: ctx.householdId,
            utilityBillId: billId,
            expenseId,
            amount: body.amount,
            paymentDate: body.paymentDate,
            paymentMethodId,
            paidByMemberId,
            reference: body.reference ?? null,
            createdByMemberId: ctx.memberId,
          },
          tx,
        );

        const state = computeBillStatus(terms, [
          ...facts,
          { amount: body.amount, paymentDate: body.paymentDate },
        ]);
        const updatedBill = await this.bills.update(
          billId,
          { paidAmount: state.paidAmount, status: state.status },
          tx,
        );

        await this.audit.record(
          {
            householdId: ctx.householdId,
            actorUserId: ctx.userId,
            action: 'EXPENSE_CREATED',
            entityType: 'expense',
            entityId: expenseId,
            after: { ...toExpenseSnapshot(expense), sourceType: 'UTILITY_PAYMENT', paymentId },
          },
          tx,
        );
        await this.audit.record(
          {
            householdId: ctx.householdId,
            actorUserId: ctx.userId,
            action: 'UTILITY_PAYMENT_RECORDED',
            entityType: 'utility_payment',
            entityId: paymentId,
            before: { billStatus: bill.status, paidAmount: formatMoney(bill.paidAmount) },
            after: {
              billId,
              expenseId,
              amount: body.amount,
              paymentDate: body.paymentDate,
              billStatus: state.status,
              paidAmount: state.paidAmount,
            },
          },
          tx,
        );

        const response = { payment: toPaymentDto(payment), bill: toBillDto(updatedBill, ctx.today) };
        await this.idempotency.complete(ctx.userId, RECORD_ROUTE, idempotencyKey, 201, response, tx);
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

  /** PAY-03, BR-PAY-11: voids the linked expense and recomputes the bill in one transaction. */
  async void(ctx: HouseholdContext, paymentId: string, reason: string) {
    return this.uow.run(async (tx) => {
      const found = await this.payments.findById(ctx.householdId, paymentId, tx);
      if (!found) throw DomainError.notFound();
      const bill = await this.lockBill(ctx.householdId, found.utilityBillId, tx);
      const payment = await this.payments.findById(ctx.householdId, paymentId, tx);
      if (!payment) throw DomainError.notFound();
      if (payment.status === 'VOID') {
        throw DomainError.conflict(ErrorCodes.ALREADY_VOID, 'Payment is already void');
      }

      const voidedAt = this.clock.now();
      const voided = await this.payments.markVoid(
        paymentId,
        { voidedAt, voidedByMemberId: ctx.memberId, voidReason: reason },
        tx,
      );

      await this.expenses.lockForUpdate(ctx.householdId, payment.expenseId, tx);
      const expense = await this.expenses.findById(ctx.householdId, payment.expenseId, tx);
      if (expense && expense.status === 'ACTIVE') {
        await this.expenses.markVoid(
          payment.expenseId,
          { voidedAt, voidedByMemberId: ctx.memberId, voidReason: reason },
          tx,
        );
        await this.audit.record(
          {
            householdId: ctx.householdId,
            actorUserId: ctx.userId,
            action: 'EXPENSE_VOIDED',
            entityType: 'expense',
            entityId: payment.expenseId,
            before: { status: 'ACTIVE' },
            after: { status: 'VOID', reason, via: 'VOID_UTILITY_PAYMENT', paymentId },
          },
          tx,
        );
      }

      const state = computeBillStatus(
        billTerms(bill),
        await this.activeFacts(ctx.householdId, bill.id, tx),
      );
      const updatedBill = await this.bills.update(
        bill.id,
        { paidAmount: state.paidAmount, status: state.status },
        tx,
      );
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'UTILITY_PAYMENT_VOIDED',
          entityType: 'utility_payment',
          entityId: paymentId,
          before: { status: 'ACTIVE', billStatus: bill.status, paidAmount: formatMoney(bill.paidAmount) },
          after: { status: 'VOID', reason, billStatus: state.status, paidAmount: state.paidAmount },
        },
        tx,
      );
      return { payment: toPaymentDto(voided), bill: toBillDto(updatedBill, ctx.today) };
    });
  }

  private async lockBill(householdId: string, billId: string, tx: TxClient): Promise<BillWithAccount> {
    if (!(await this.bills.lockForUpdate(householdId, billId, tx))) throw DomainError.notFound();
    const bill = await this.bills.findById(householdId, billId, tx);
    if (!bill) throw DomainError.notFound();
    return bill;
  }

  private async activeFacts(householdId: string, billId: string, tx: TxClient): Promise<PaymentFact[]> {
    const active = await this.payments.listForBill(householdId, billId, true, tx);
    return active.map((p) => ({ amount: formatMoney(p.amount), paymentDate: fromDbDate(p.paymentDate) }));
  }
}
