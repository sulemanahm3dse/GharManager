export const MemberRoles = ['OWNER', 'ADMIN', 'MEMBER'] as const;
export type MemberRole = (typeof MemberRoles)[number];

export const Actions = [
  'household.view',
  'household.update',
  'household.delete',
  'members.invite',
  'members.remove',
  'members.change_role',
  'members.view',
  'invitations.manage',
  'ownership.transfer',
  'expenses.create',
  'expenses.edit',
  'expenses.void',
  'budgets.manage',
  'utilities.manage',
  'exports.request',
] as const;

export type Action = (typeof Actions)[number];

const MATRIX: Record<MemberRole, ReadonlySet<Action>> = {
  OWNER: new Set(Actions),
  ADMIN: new Set([
    'household.view',
    'household.update',
    'members.invite',
    'members.remove',
    'members.view',
    'invitations.manage',
    'expenses.create',
    'expenses.edit',
    'expenses.void',
    'budgets.manage',
    'utilities.manage',
    'exports.request',
  ]),
  MEMBER: new Set([
    'household.view',
    'members.view',
    'expenses.create',
    'expenses.edit',
    'utilities.manage',
  ]),
};

export function can(role: MemberRole, action: Action): boolean {
  return MATRIX[role]?.has(action) ?? false;
}

/** Roles an inviter may grant. */
export function grantableRoles(inviterRole: MemberRole): MemberRole[] {
  if (inviterRole === 'OWNER') return ['ADMIN', 'MEMBER'];
  if (inviterRole === 'ADMIN') return ['MEMBER'];
  return [];
}
