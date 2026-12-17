import { Injectable } from '@nestjs/common';
import { ErrorCodes, type ExpenseSummaryQuery } from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { DomainError } from '../../../common/errors/domain-error';
import { ExpenseCategoriesRepository } from '../../catalog/repositories/expense-categories.repository';
import { PaymentMethodsRepository } from '../../catalog/repositories/payment-methods.repository';
import { HouseholdsRepository } from '../../households/repositories/households.repository';
import { fromCents, toCents } from '../domain/expense-amount';
import { MAX_REPORT_RANGE_YEARS, fromDbDate, isRangeWithinYears } from '../domain/expense-date';
import { csvRow, resolveReportRange, sharePercentages } from '../domain/expense-report';
import { formatMoney, memberLabel } from '../mappers/expense.mapper';
import {
  type ExpenseFilters,
  ExpensesRepository,
  type SummaryField,
} from '../repositories/expenses.repository';
import { assertStatusFilterAllowed } from './expenses.service';

const MAX_EXPORT_ROWS = 50_000;

const GROUP_FIELDS: Record<ExpenseSummaryQuery['groupBy'], SummaryField> = {
  category: 'categoryId',
  member: 'paidByMemberId',
  paymentMethod: 'paymentMethodId',
  day: 'expenseDate',
  month: 'expenseDate',
};

type Group = { key: string | null; amountCents: bigint; count: number };

@Injectable()
export class ExpenseReportsService {
  constructor(
    private readonly expenses: ExpensesRepository,
    private readonly categories: ExpenseCategoriesRepository,
    private readonly paymentMethods: PaymentMethodsRepository,
    private readonly households: HouseholdsRepository,
    private readonly audit: AuditService,
  ) {}

  async summary(ctx: HouseholdContext, query: ExpenseSummaryQuery) {
    assertStatusFilterAllowed(ctx, query.status);
    const range = resolveReportRange(query.from, query.to, ctx.today);
    this.assertRange(range.from, range.to);

    const filters: ExpenseFilters = { ...query, from: range.from, to: range.to };
    const rows = await this.expenses.sumBy(ctx.householdId, filters, GROUP_FIELDS[query.groupBy]);

    const merged = new Map<string | null, Group>();
    for (const row of rows) {
      let key = row.key instanceof Date ? fromDbDate(row.key) : row.key;
      if (query.groupBy === 'month' && key) key = key.slice(0, 7);
      const group = merged.get(key) ?? { key, amountCents: 0n, count: 0 };
      group.amountCents += toCents(formatMoney(row.amount));
      group.count += row.count;
      merged.set(key, group);
    }

    const groups = [...merged.values()];
    if (query.groupBy === 'day' || query.groupBy === 'month') {
      groups.sort((a, b) => (a.key ?? '').localeCompare(b.key ?? ''));
    } else {
      groups.sort((a, b) =>
        b.amountCents > a.amountCents ? 1 : b.amountCents < a.amountCents ? -1 : 0,
      );
    }

    const labels = await this.labelsFor(ctx.householdId, query.groupBy, groups);
    const amounts = groups.map((g) => fromCents(g.amountCents));
    const percentages = sharePercentages(amounts);
    const total = groups.reduce((sum, g) => sum + g.amountCents, 0n);

    return {
      from: range.from,
      to: range.to,
      total: fromCents(total),
      groups: groups.map((g, i) => ({
        key: g.key,
        label: labels.get(g.key) ?? g.key ?? 'Unknown',
        amount: amounts[i],
        count: g.count,
        percentage: percentages[i],
      })),
    };
  }

  async exportCsv(ctx: HouseholdContext, filters: ExpenseFilters) {
    assertStatusFilterAllowed(ctx, filters.status);
    if (filters.from && filters.to) this.assertRange(filters.from, filters.to);

    const rows = await this.expenses.listForExport(ctx.householdId, filters, MAX_EXPORT_ROWS + 1);
    if (rows.length > MAX_EXPORT_ROWS) {
      throw new DomainError('EXPORT_TOO_LARGE', 'Too many rows; narrow the filters', 422, {
        maxRows: MAX_EXPORT_ROWS,
      });
    }

    const lines = [
      csvRow([
        'date',
        'amount',
        'category',
        'payment_method',
        'paid_by',
        'created_by',
        'description',
        'notes',
        'source',
        'status',
      ]),
      ...rows.map((e) =>
        csvRow([
          fromDbDate(e.expenseDate),
          formatMoney(e.amount),
          e.category.name,
          e.paymentMethod?.name,
          e.paidBy ? memberLabel(e.paidBy) : null,
          memberLabel(e.createdBy),
          e.description,
          e.notes,
          e.sourceType,
          e.status,
        ]),
      ),
    ];

    await this.audit.record({
      householdId: ctx.householdId,
      actorUserId: ctx.userId,
      action: 'DATA_EXPORTED',
      entityType: 'expense_export',
      after: {
        format: 'csv',
        rows: rows.length,
        from: filters.from ?? null,
        to: filters.to ?? null,
      },
    });

    return {
      filename: `expenses-${ctx.today}.csv`,
      content: `${lines.join('\r\n')}\r\n`,
    };
  }

  private assertRange(from: string, to: string) {
    if (!isRangeWithinYears(from, to, MAX_REPORT_RANGE_YEARS)) {
      throw DomainError.validation('Date range must be ordered and at most 5 years', {
        field: 'to',
        code: ErrorCodes.VALIDATION_FAILED,
      });
    }
  }

  private async labelsFor(
    householdId: string,
    groupBy: ExpenseSummaryQuery['groupBy'],
    groups: Group[],
  ): Promise<Map<string | null, string>> {
    const ids = groups.map((g) => g.key).filter((k): k is string => k !== null);
    switch (groupBy) {
      case 'category': {
        const rows = await this.categories.listByIds(householdId, ids);
        return new Map(rows.map((c) => [c.id, c.name]));
      }
      case 'paymentMethod': {
        const rows = await this.paymentMethods.listByIds(householdId, ids);
        return new Map<string | null, string>([
          [null, 'Not specified'],
          ...rows.map((m): [string, string] => [m.id, m.name]),
        ]);
      }
      case 'member': {
        const rows = await this.households.listMembers(householdId, 'all');
        return new Map<string | null, string>([
          [null, 'Unassigned'],
          ...rows.map((m): [string, string] => [m.id, memberLabel(m)]),
        ]);
      }
      case 'day':
      case 'month':
        return new Map();
    }
  }
}
