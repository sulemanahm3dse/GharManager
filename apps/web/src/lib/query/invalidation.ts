import { type QueryClient } from '@tanstack/react-query';
import { queryKeys } from './keys';

export function invalidateHousehold(queryClient: QueryClient, householdId: string) {
  return queryClient.invalidateQueries({ queryKey: queryKeys.household(householdId) });
}

export function invalidateExpenses(queryClient: QueryClient, householdId: string) {
  return queryClient.invalidateQueries({ queryKey: queryKeys.expenses(householdId) });
}

export function invalidateUtilities(queryClient: QueryClient, householdId: string) {
  return queryClient.invalidateQueries({ queryKey: queryKeys.utilities(householdId) });
}

/** Anything that changes spending also moves the dashboard and budget figures. */
export function invalidateSpending(queryClient: QueryClient, householdId: string) {
  return Promise.all([
    invalidateExpenses(queryClient, householdId),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(householdId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.budgets(householdId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.occurrences(householdId) }),
    queryClient.invalidateQueries({ queryKey: [...queryKeys.household(householdId), 'calendar'] }),
    queryClient.invalidateQueries({ queryKey: queryKeys.groceries(householdId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.maintenance(householdId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.reports(householdId) }),
  ]);
}
