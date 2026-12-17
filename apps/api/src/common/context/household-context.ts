import { type MemberRole } from '@gharmanager/shared';

export type HouseholdContext = {
  userId: string;
  memberId: string;
  householdId: string;
  role: MemberRole;
  today: string;
};

export type AuthUser = {
  id: string;
  email: string;
};
