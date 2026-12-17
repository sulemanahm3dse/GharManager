import { type BillStatus, compareMoney, normalizeMoney, subtractMoney } from '@gharmanager/shared';

export type BillTerms = {
  amountDue: string;
  amountDueLate: string | null;
  dueDate: string;
};

export const ZERO_MONEY = '0.00';

/** A21, BR-PAY-4: on or before the due date the on-time amount applies; after it the late amount, if any. */
export function payableAsOf(bill: BillTerms, on: string): string {
  const amount = on <= bill.dueDate ? bill.amountDue : (bill.amountDueLate ?? bill.amountDue);
  return normalizeMoney(amount);
}

/** BR-PAY-4: `paid + amount <= payableAsOf(paymentDate)`, floored at zero. */
export function maxAllowedPayment(bill: BillTerms, paidAmount: string, paymentDate: string): string {
  const remaining = subtractMoney(payableAsOf(bill, paymentDate), paidAmount);
  return compareMoney(remaining, ZERO_MONEY) > 0 ? remaining : ZERO_MONEY;
}

export function isOverpayment(
  bill: BillTerms,
  paidAmount: string,
  amount: string,
  paymentDate: string,
): boolean {
  return compareMoney(amount, maxAllowedPayment(bill, paidAmount, paymentDate)) > 0;
}

/** Display balance: settled and void bills owe nothing; otherwise payable today minus paid. */
export function outstandingAsOf(
  bill: BillTerms,
  paidAmount: string,
  status: BillStatus,
  today: string,
): string {
  if (status === 'PAID' || status === 'VOID') return ZERO_MONEY;
  return maxAllowedPayment(bill, paidAmount, today);
}
