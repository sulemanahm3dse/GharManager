import { type BillStatus, addMoney, compareMoney } from '@gharmanager/shared';
import { type BillTerms, ZERO_MONEY, payableAsOf } from './payable';

export type PaymentFact = { amount: string; paymentDate: string };

export type BillState = {
  paidAmount: string;
  status: Exclude<BillStatus, 'VOID'>;
};

/**
 * BR-PAY-6, BR-PAY-7: settlement is judged at the latest active payment date, so a bill paid
 * on time stays PAID after the due date and a bill completed late is held to the late amount.
 */
export function computeBillStatus(bill: BillTerms, activePayments: readonly PaymentFact[]): BillState {
  if (activePayments.length === 0) {
    const status = compareMoney(bill.amountDue, ZERO_MONEY) === 0 ? 'PAID' : 'OPEN';
    return { paidAmount: ZERO_MONEY, status };
  }
  const paidAmount = activePayments.reduce<string>((sum, p) => addMoney(sum, p.amount), ZERO_MONEY);
  const latest = activePayments.reduce(
    (max, p) => (p.paymentDate > max ? p.paymentDate : max),
    activePayments[0]!.paymentDate,
  );
  const status = compareMoney(paidAmount, payableAsOf(bill, latest)) >= 0 ? 'PAID' : 'PARTIALLY_PAID';
  return { paidAmount, status };
}

/** "Overdue" is derived, never stored (doc 06 section 3). */
export function isBillOverdue(status: BillStatus, dueDate: string, today: string): boolean {
  return (status === 'OPEN' || status === 'PARTIALLY_PAID') && dueDate < today;
}
