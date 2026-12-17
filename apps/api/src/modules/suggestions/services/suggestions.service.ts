import { Injectable } from '@nestjs/common';
import {
  type DateOnly,
  RECURRING_CANDIDATE_LOOKBACK_DAYS,
  RECURRING_CANDIDATE_MIN_COUNT,
  RECURRING_CANDIDATE_MIN_SPAN_DAYS,
  yearMonthOf,
} from '@gharmanager/shared';
import { type HouseholdContext } from '../../../common/context/household-context';
import { PrismaService } from '../../../common/db/prisma.service';
import { BudgetsService } from '../../budgets/services/budgets.service';
import { addDays, fromDbDate, toDbDate } from '../../expenses/domain/expense-date';
import { formatMoney } from '../../expenses/mappers/expense.mapper';
import {
  budgetPacingSuggestion,
  recurringCandidates,
  type SuggestionDto,
} from '../domain/smart-suggestions';

@Injectable()
export class SuggestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly budgets: BudgetsService,
  ) {}

  async list(ctx: HouseholdContext): Promise<{ generatedAt: string; data: SuggestionDto[] }> {
    const month = yearMonthOf(ctx.today as DateOnly);
    const lookbackFrom = addDays(ctx.today, -RECURRING_CANDIDATE_LOOKBACK_DAYS);

    const [budget, manuals, rules] = await Promise.all([
      this.budgets.viewForMonth(ctx, month),
      this.prisma.expense.findMany({
        where: {
          householdId: ctx.householdId,
          status: 'ACTIVE',
          sourceType: 'MANUAL',
          expenseDate: { gte: toDbDate(lookbackFrom) },
        },
        select: {
          categoryId: true,
          amount: true,
          expenseDate: true,
          category: { select: { name: true } },
        },
        orderBy: [{ expenseDate: 'asc' }, { id: 'asc' }],
        take: 500,
      }),
      this.prisma.recurringExpense.findMany({
        where: { householdId: ctx.householdId, status: 'ACTIVE' },
        select: { categoryId: true, amount: true },
        take: 200,
      }),
    ]);

    const data: SuggestionDto[] = [];

    if (budget) {
      const pacing = budgetPacingSuggestion({
        month: budget.month,
        elapsedFraction: budget.elapsedFraction,
        utilizationPct: budget.utilizationPct,
        status: budget.status,
        spentTotal: budget.spentTotal,
        totalAmount: budget.effectiveTotal ?? budget.totalAmount,
      });
      if (pacing) data.push(pacing);
    }

    data.push(
      ...recurringCandidates(
        manuals.map((e) => ({
          categoryId: e.categoryId,
          categoryName: e.category.name,
          amount: formatMoney(e.amount),
          expenseDate: fromDbDate(e.expenseDate),
        })),
        rules.map((r) => ({
          categoryId: r.categoryId,
          amount: formatMoney(r.amount),
        })),
        {
          minCount: RECURRING_CANDIDATE_MIN_COUNT,
          minSpanDays: RECURRING_CANDIDATE_MIN_SPAN_DAYS,
        },
      ),
    );

    return { generatedAt: new Date().toISOString(), data };
  }
}
