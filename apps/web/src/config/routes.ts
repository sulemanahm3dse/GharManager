export const routes = {
  home: '/',
  login: '/login',
  register: '/register',
  onboarding: '/onboarding',
  dashboard: (householdId: string) => `/h/${householdId}/dashboard`,
  expenses: (householdId: string) => `/h/${householdId}/expenses`,
  newExpense: (householdId: string) => `/h/${householdId}/expenses/new`,
  expense: (householdId: string, expenseId: string) => `/h/${householdId}/expenses/${expenseId}`,
  budget: (householdId: string) => `/h/${householdId}/budget`,
  recurring: (householdId: string) => `/h/${householdId}/recurring`,
  utilities: (householdId: string) => `/h/${householdId}/utilities`,
  newUtilityAccount: (householdId: string) => `/h/${householdId}/utilities/accounts/new`,
  utilityAccount: (householdId: string, accountId: string) =>
    `/h/${householdId}/utilities/accounts/${accountId}`,
  newUtilityBill: (householdId: string, accountId?: string) =>
    accountId
      ? `/h/${householdId}/utilities/bills/new?accountId=${accountId}`
      : `/h/${householdId}/utilities/bills/new`,
  utilityBill: (householdId: string, billId: string) =>
    `/h/${householdId}/utilities/bills/${billId}`,
  groceries: (householdId: string) => `/h/${householdId}/groceries`,
  shoppingList: (householdId: string, listId: string) =>
    `/h/${householdId}/groceries/${listId}`,
  maintenance: (householdId: string) => `/h/${householdId}/maintenance`,
  maintenanceTask: (householdId: string, taskId: string) =>
    `/h/${householdId}/maintenance/${taskId}`,
  calendar: (householdId: string) => `/h/${householdId}/calendar`,
  catalog: (householdId: string) => `/h/${householdId}/settings/catalog`,
  members: (householdId: string) => `/h/${householdId}/members`,
  settings: (householdId: string) => `/h/${householdId}/settings`,
  profile: '/profile',
  notifications: '/notifications',
  reports: (householdId: string) => `/h/${householdId}/reports`,
  cancelDeletion: '/account/cancel-deletion',
} as const;
