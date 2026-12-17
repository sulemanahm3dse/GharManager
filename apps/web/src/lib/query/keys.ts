export const queryKeys = {
  root: ['gharmanager'] as const,
  me: () => [...queryKeys.root, 'me'] as const,
  publicConfig: () => [...queryKeys.root, 'config', 'public'] as const,
  health: () => [...queryKeys.root, 'health'] as const,
  household: (householdId: string) => [...queryKeys.root, 'household', householdId] as const,
  dashboard: (householdId: string) => [...queryKeys.household(householdId), 'dashboard'] as const,
  expenses: (householdId: string) => [...queryKeys.household(householdId), 'expenses'] as const,
  expenseList: (householdId: string, filters: Record<string, string | undefined>) =>
    [...queryKeys.expenses(householdId), 'list', filters] as const,
  expense: (householdId: string, expenseId: string) =>
    [...queryKeys.expenses(householdId), 'detail', expenseId] as const,
  categories: (householdId: string) => [...queryKeys.household(householdId), 'categories'] as const,
  paymentMethods: (householdId: string) =>
    [...queryKeys.household(householdId), 'payment-methods'] as const,
  budgets: (householdId: string) => [...queryKeys.household(householdId), 'budgets'] as const,
  budget: (householdId: string, month: string) =>
    [...queryKeys.budgets(householdId), month] as const,
  recurringRules: (householdId: string) =>
    [...queryKeys.household(householdId), 'recurring-rules'] as const,
  occurrences: (householdId: string) =>
    [...queryKeys.household(householdId), 'recurring-occurrences'] as const,
  utilities: (householdId: string) => [...queryKeys.household(householdId), 'utilities'] as const,
  utilityProviders: (householdId: string, utilityType?: string) =>
    [...queryKeys.utilities(householdId), 'providers', utilityType ?? 'all'] as const,
  utilityAccounts: (householdId: string, includeArchived = false) =>
    [...queryKeys.utilities(householdId), 'accounts', { includeArchived }] as const,
  utilityAccount: (householdId: string, accountId: string) =>
    [...queryKeys.utilities(householdId), 'accounts', accountId] as const,
  utilityAccountAnalysis: (householdId: string, accountId: string, months: number) =>
    [...queryKeys.utilityAccount(householdId, accountId), 'analysis', months] as const,
  utilityBills: (householdId: string) => [...queryKeys.utilities(householdId), 'bills'] as const,
  utilityBillList: (householdId: string, filters: Record<string, string | boolean | undefined>) =>
    [...queryKeys.utilityBills(householdId), 'list', filters] as const,
  utilityBill: (householdId: string, billId: string) =>
    [...queryKeys.utilityBills(householdId), 'detail', billId] as const,
  meterReadings: (householdId: string, accountId: string) =>
    [...queryKeys.utilities(householdId), 'meter-readings', accountId] as const,
  notificationsRoot: () => [...queryKeys.root, 'notifications'] as const,
  notifications: (opts?: { unread?: boolean; householdId?: string }) =>
    [...queryKeys.notificationsRoot(), opts ?? {}] as const,
  unreadCount: (householdId?: string) =>
    [...queryKeys.root, 'unread-count', householdId ?? 'all'] as const,
  notificationPrefs: (householdId: string) =>
    [...queryKeys.root, 'notification-prefs', householdId] as const,
  reports: (householdId: string) => [...queryKeys.household(householdId), 'reports'] as const,
  monthlyReport: (householdId: string, month: string) =>
    [...queryKeys.reports(householdId), 'monthly', month] as const,
  utilitiesReport: (householdId: string, from: string, to: string) =>
    [...queryKeys.reports(householdId), 'utilities', from, to] as const,
  budgetPerformanceReport: (householdId: string, month: string) =>
    [...queryKeys.reports(householdId), 'budget-performance', month] as const,
  forecastReport: (householdId: string, month: string) =>
    [...queryKeys.reports(householdId), 'forecast', month] as const,
  yearlyReport: (householdId: string, year: number) =>
    [...queryKeys.reports(householdId), 'yearly', year] as const,
  trendsReport: (householdId: string, months: number, groupBy: string) =>
    [...queryKeys.reports(householdId), 'trends', months, groupBy] as const,
  recurringSummaryReport: (householdId: string) =>
    [...queryKeys.reports(householdId), 'recurring-summary'] as const,
  budgetHistory: (householdId: string, months: number) =>
    [...queryKeys.budgets(householdId), 'history', months] as const,
  groceries: (householdId: string) => [...queryKeys.household(householdId), 'groceries'] as const,
  shoppingLists: (householdId: string, status?: string) =>
    [...queryKeys.groceries(householdId), 'lists', status ?? 'all'] as const,
  shoppingList: (householdId: string, listId: string) =>
    [...queryKeys.groceries(householdId), 'list', listId] as const,
  frequentGroceryItems: (householdId: string) =>
    [...queryKeys.groceries(householdId), 'frequent'] as const,
  maintenance: (householdId: string) =>
    [...queryKeys.household(householdId), 'maintenance'] as const,
  maintenanceSuggestions: (householdId: string) =>
    [...queryKeys.maintenance(householdId), 'suggestions'] as const,
  maintenanceTasks: (householdId: string, filters: Record<string, string | boolean | undefined>) =>
    [...queryKeys.maintenance(householdId), 'tasks', filters] as const,
  maintenanceTask: (householdId: string, taskId: string) =>
    [...queryKeys.maintenance(householdId), 'task', taskId] as const,
  calendar: (householdId: string, from: string, to: string) =>
    [...queryKeys.household(householdId), 'calendar', from, to] as const,
  reminders: (householdId: string, type?: string) =>
    [...queryKeys.household(householdId), 'reminders', type ?? 'all'] as const,
  suggestions: (householdId: string) =>
    [...queryKeys.household(householdId), 'suggestions'] as const,
};
