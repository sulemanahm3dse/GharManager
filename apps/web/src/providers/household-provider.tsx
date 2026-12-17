'use client';

import { createContext, useContext } from 'react';
import { can, type Action, type MemberRole } from '@gharmanager/shared';
import { useHousehold } from '@/features/households/api/households';

type HouseholdValue = {
  householdId: string;
  role: MemberRole | null;
  can: (action: Action) => boolean;
};

const HouseholdContext = createContext<HouseholdValue | null>(null);

export function HouseholdProvider({
  householdId,
  children,
}: {
  householdId: string;
  children: React.ReactNode;
}) {
  const { data } = useHousehold(householdId);
  const role = data?.role ?? null;
  const value: HouseholdValue = {
    householdId,
    role,
    can: (action) => (role ? can(role, action) : false),
  };
  return <HouseholdContext.Provider value={value}>{children}</HouseholdContext.Provider>;
}

export function useHouseholdContext() {
  const value = useContext(HouseholdContext);
  if (!value) {
    throw new Error('useHouseholdContext must be used within HouseholdProvider');
  }
  return value;
}
