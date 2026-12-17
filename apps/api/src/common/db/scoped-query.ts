/** Helpers for household-scoped repository queries. */

export type HouseholdScope = {
  householdId: string;
};

export function withHousehold<T extends Record<string, unknown>>(
  householdId: string,
  where: T,
): T & { householdId: string } {
  return { ...where, householdId };
}

export function byIdInHousehold(id: string, householdId: string) {
  return { id, householdId };
}
