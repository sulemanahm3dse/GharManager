import { useQuery } from '@tanstack/react-query';
import { type BudgetStatus } from '@/components/feedback/utilization-bar';
import { apiClient } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';
import { type BudgetCategoryLine } from '@/features/budgets/api/budgets';
import { type ExpenseDto } from '@/features/expenses/api/expenses';
import { type OccurrenceDto } from '@/features/recurring/api/recurring';
import { type UtilityBillDto } from '@/features/utilities/api/utilities';

/** Widgets fail independently; `data` is absent when `status` is `error`. */
type Widget<T> =
  | { status: 'ok'; metric: string | null; data: T }
  | { status: 'error'; metric: string | null; data?: undefined };

export type DashboardWidgets = {
  spentThisMonth?: Widget<{ month: string; from: string; to: string; total: string; count: number }>;
  categoryBreakdown?: Widget<{
    month: string;
    total: string;
    groups: Array<{
      categoryId: string | null;
      name: string;
      color: string | null;
      archived: boolean;
      amount: string;
      count: number;
      percentage: number;
    }>;
  }>;
  monthOverMonth?: Widget<{
    current: { from: string; to: string; amount: string };
    previous: { from: string; to: string; amount: string };
    change: string;
    changePct: number | null;
  }>;
  budget?: Widget<
    | { exists: false; month: string }
    | {
        exists: true;
        month: string;
        totalAmount: string;
        spentTotal: string;
        remaining: string;
        utilizationPct: number | null;
        status: BudgetStatus;
        elapsedFraction: number;
        topCategories: BudgetCategoryLine[];
        updatedAt: string;
      }
  >;
  needsConfirmation?: Widget<{
    count: number;
    dueCount: number;
    until: string;
    items: OccurrenceDto[];
  }>;
  recentTransactions?: Widget<{ items: ExpenseDto[] }>;
  upcomingBills?: Widget<{ items: UtilityBillDto[]; until: string }>;
  outstandingTotal?: Widget<{ total: string; billCount: number; metric: 'Outstanding' }>;
  unreadNotifications?: Widget<{ count: number }>;
  attention?: Widget<{
    items: Array<{
      type: 'BUDGET_TOTAL' | 'BUDGET_CATEGORY' | 'OVERDUE_BILL' | 'UNUSUALLY_HIGH_BILL';
      categoryId: string | null;
      name: string | null;
      status: BudgetStatus | string | null;
      utilizationPct: number | null;
      spent: string | null;
      limit: string | null;
      billId?: string;
      outstanding?: string;
      dueDate?: string;
    }>;
  }>;
  groceries?: Widget<{
    openListCount: number;
    itemsRemaining: number;
    tripCountThisMonth: number;
    tripTotalThisMonth: string;
  }>;
  maintenance?: Widget<{
    data: Array<{
      id: string;
      title: string;
      category: string;
      dueDate: string;
      estimatedCost: string | null;
      isOverdue: boolean;
    }>;
  }>;
  upcomingReminders?: Widget<{
    data: Array<{
      date: string;
      type: string;
      title: string;
      entityType: string;
      entityId: string;
      amount: string | null;
      status: string;
      isOverdue: boolean;
    }>;
  }>;
};

export type DashboardResponse = {
  generatedAt: string;
  today: string;
  widgets: DashboardWidgets;
};

export function useDashboard(householdId: string) {
  return useQuery({
    queryKey: queryKeys.dashboard(householdId),
    queryFn: () => apiClient<DashboardResponse>(`/households/${householdId}/dashboard`),
    staleTime: 0,
  });
}
