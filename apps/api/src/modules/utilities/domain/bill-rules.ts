import { compareMoney } from '@gharmanager/shared';
import { addDays, expenseDateIssue } from '../../expenses/domain/expense-date';

/** BR-UTL-2: semi-annual and yearly plans fit; anything longer is a data-entry error. */
export const MAX_BILL_PERIOD_DAYS = 366;

/** BR-UTL-4: same amount with a due date this close to another bill is a soft duplicate. */
export const SOFT_DUPLICATE_DUE_WINDOW_DAYS = 7;
export const MAX_DUPLICATE_CANDIDATES = 5;

/** Doc 06 section 4: fewer than 30 active accounts per household. */
export const MAX_ACTIVE_UTILITY_ACCOUNTS = 30;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type BillShape = {
  billingPeriodStart: string;
  billingPeriodEnd: string;
  dueDate: string;
  amountDue: string;
  amountDueLate: string | null;
};

export type BillShapeIssue = { field: keyof BillShape; message: string };

export function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000,
  );
}

/** BR-UTL-2, BR-UTL-3 on the merged bill (edits can change one side of a pair). */
export function billShapeIssue(b: BillShape): BillShapeIssue | null {
  if (b.billingPeriodEnd < b.billingPeriodStart) {
    return { field: 'billingPeriodEnd', message: 'billingPeriodEnd must be on or after billingPeriodStart' };
  }
  if (daysBetween(b.billingPeriodStart, b.billingPeriodEnd) > MAX_BILL_PERIOD_DAYS) {
    return { field: 'billingPeriodEnd', message: `Billing period may not exceed ${MAX_BILL_PERIOD_DAYS} days` };
  }
  if (b.dueDate < b.billingPeriodStart) {
    return { field: 'dueDate', message: 'dueDate must be on or after billingPeriodStart' };
  }
  if (b.amountDueLate !== null && compareMoney(b.amountDueLate, b.amountDue) < 0) {
    return { field: 'amountDueLate', message: 'amountDueLate must be at least amountDue' };
  }
  return null;
}

export function softDuplicateDueWindow(dueDate: string): { from: string; to: string } {
  return {
    from: addDays(dueDate, -SOFT_DUPLICATE_DUE_WINDOW_DAYS),
    to: addDays(dueDate, SOFT_DUPLICATE_DUE_WINDOW_DAYS),
  };
}

export type PaymentDateIssue = 'DATE_IN_FUTURE' | 'DATE_BEFORE_PERIOD' | 'DATE_TOO_OLD';

/** BR-PAY-3 */
export function paymentDateIssue(
  paymentDate: string,
  billingPeriodStart: string,
  today: string,
): PaymentDateIssue | null {
  if (paymentDate > today) return 'DATE_IN_FUTURE';
  if (paymentDate < billingPeriodStart) return 'DATE_BEFORE_PERIOD';
  return expenseDateIssue(paymentDate, today);
}

/** BR-PAY-10: "K-Electric, bill for Jan 2027". */
export function linkedExpenseDescription(providerName: string, billingPeriodEnd: string): string {
  const month = MONTHS[Number(billingPeriodEnd.slice(5, 7)) - 1];
  return `${providerName}, bill for ${month} ${billingPeriodEnd.slice(0, 4)}`;
}
