import { type MeterReading, type Prisma, type UtilityProvider } from '@prisma/client';
import { type BillLineItem } from '@gharmanager/shared';
import { fromDbDate } from '../../expenses/domain/expense-date';
import { formatMoney, memberLabel } from '../../expenses/mappers/expense.mapper';
import { isBillOverdue } from '../domain/bill-status';
import { type HighBillResult } from '../domain/high-bill';
import { type ReadingPoint, consumptionSince } from '../domain/meter-sequence';
import { type BillTerms, outstandingAsOf, payableAsOf } from '../domain/payable';
import { type AccountWithRelations } from '../repositories/utility-accounts.repository';
import { type BillWithAccount } from '../repositories/utility-bills.repository';
import { type PaymentWithRelations } from '../repositories/utility-payments.repository';

export function formatUnits(value: Prisma.Decimal | null | undefined): string | null {
  return value ? value.toFixed(3) : null;
}

export function providerLabel(a: {
  customProviderName: string | null;
  provider: { name: string } | null;
  nickname: string;
}): string {
  return a.customProviderName ?? a.provider?.name ?? a.nickname;
}

export function toProviderDto(p: UtilityProvider) {
  return {
    id: p.id,
    name: p.name,
    utilityType: p.utilityType,
    scope: p.householdId ? ('HOUSEHOLD' as const) : ('GLOBAL' as const),
  };
}

export function toAccountDto(a: AccountWithRelations) {
  return {
    id: a.id,
    utilityType: a.utilityType,
    providerId: a.providerId,
    customProviderName: a.customProviderName,
    providerName: providerLabel(a),
    nickname: a.nickname,
    accountNumber: a.accountNumber,
    meterNumber: a.meterNumber,
    unit: a.unit,
    expenseCategoryId: a.expenseCategoryId,
    category: {
      id: a.expenseCategory.id,
      name: a.expenseCategory.name,
      archived: a.expenseCategory.archivedAt !== null,
    },
    notes: a.notes,
    isActive: a.isActive,
    archivedAt: a.archivedAt?.toISOString() ?? null,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  };
}

export function toAccountSnapshot(a: AccountWithRelations) {
  return {
    utilityType: a.utilityType,
    providerId: a.providerId,
    customProviderName: a.customProviderName,
    nickname: a.nickname,
    accountNumber: a.accountNumber,
    meterNumber: a.meterNumber,
    unit: a.unit,
    expenseCategoryId: a.expenseCategoryId,
    notes: a.notes,
  };
}

export function toLineItems(value: Prisma.JsonValue): BillLineItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const { label, amount } = item as Record<string, unknown>;
      if (typeof label === 'string' && typeof amount === 'string') return [{ label, amount }];
    }
    return [];
  });
}

export function billTerms(b: {
  amountDue: Prisma.Decimal;
  amountDueLate: Prisma.Decimal | null;
  dueDate: Date;
}): BillTerms {
  return {
    amountDue: formatMoney(b.amountDue),
    amountDueLate: b.amountDueLate ? formatMoney(b.amountDueLate) : null,
    dueDate: fromDbDate(b.dueDate),
  };
}

export function toBillSnapshot(b: BillWithAccount) {
  return {
    billingPeriodStart: fromDbDate(b.billingPeriodStart),
    billingPeriodEnd: fromDbDate(b.billingPeriodEnd),
    issueDate: b.issueDate ? fromDbDate(b.issueDate) : null,
    dueDate: fromDbDate(b.dueDate),
    amountDue: formatMoney(b.amountDue),
    amountDueLate: b.amountDueLate ? formatMoney(b.amountDueLate) : null,
    unitsConsumed: formatUnits(b.unitsConsumed),
    billReference: b.billReference,
    lineItems: toLineItems(b.lineItems),
  };
}

export type BillSnapshot = ReturnType<typeof toBillSnapshot>;

export function toBillDto(b: BillWithAccount, today: string) {
  const terms = billTerms(b);
  const paidAmount = formatMoney(b.paidAmount);
  return {
    id: b.id,
    utilityAccountId: b.utilityAccountId,
    account: {
      id: b.account.id,
      nickname: b.account.nickname,
      utilityType: b.account.utilityType,
      unit: b.account.unit,
      providerName: providerLabel(b.account),
    },
    ...toBillSnapshot(b),
    paidAmount,
    status: b.status,
    outstanding: outstandingAsOf(terms, paidAmount, b.status, today),
    payableToday: b.status === 'VOID' ? '0.00' : payableAsOf(terms, today),
    isOverdue: isBillOverdue(b.status, terms.dueDate, today),
    isUnusuallyHigh: b.isUnusuallyHigh,
    enteredByMemberId: b.enteredByMemberId,
    voidedAt: b.voidedAt?.toISOString() ?? null,
    voidReason: b.voidReason,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  };
}

export function toHighBillDto(r: HighBillResult) {
  return { basis: r.basis, average: r.average, averageUnits: r.averageUnits, ratio: r.ratio };
}

export function toPaymentDto(p: PaymentWithRelations) {
  return {
    id: p.id,
    billId: p.utilityBillId,
    bill: {
      id: p.bill.id,
      utilityAccountId: p.bill.utilityAccountId,
      billingPeriodStart: fromDbDate(p.bill.billingPeriodStart),
      billingPeriodEnd: fromDbDate(p.bill.billingPeriodEnd),
      accountNickname: p.bill.account.nickname,
      utilityType: p.bill.account.utilityType,
    },
    expenseId: p.expenseId,
    amount: formatMoney(p.amount),
    paymentDate: fromDbDate(p.paymentDate),
    paymentMethodId: p.paymentMethodId,
    paymentMethod: p.paymentMethod
      ? {
          id: p.paymentMethod.id,
          name: p.paymentMethod.name,
          archived: p.paymentMethod.archivedAt !== null,
        }
      : null,
    paidByMemberId: p.paidByMemberId,
    paidBy: p.paidBy ? { memberId: p.paidBy.id, displayName: memberLabel(p.paidBy) } : null,
    reference: p.reference,
    status: p.status,
    voidedAt: p.voidedAt?.toISOString() ?? null,
    voidReason: p.voidReason,
    createdByMemberId: p.createdByMemberId,
    createdAt: p.createdAt.toISOString(),
  };
}

export function toReadingPoint(r: MeterReading): ReadingPoint {
  return {
    readingDate: fromDbDate(r.readingDate),
    readingValue: r.readingValue.toFixed(3),
    isReset: r.isReset,
  };
}

export function toReadingDto(r: MeterReading, unit: string | null, previous: MeterReading | null) {
  const point = toReadingPoint(r);
  const prev = previous ? toReadingPoint(previous) : null;
  return {
    id: r.id,
    utilityAccountId: r.utilityAccountId,
    utilityBillId: r.utilityBillId,
    readingDate: point.readingDate,
    readingValue: point.readingValue,
    isReset: r.isReset,
    unit,
    consumptionSincePrevious: consumptionSince(point, prev),
    previousReadingDate: prev?.readingDate ?? null,
    notes: r.notes,
    recordedByMemberId: r.recordedByMemberId,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}
