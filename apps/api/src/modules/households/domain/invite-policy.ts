import { type MemberRole, grantableRoles } from '@gharmanager/shared';

export function canGrantRole(inviter: MemberRole, role: MemberRole): boolean {
  return grantableRoles(inviter).includes(role);
}

export function canRevokeInvite(
  actorRole: MemberRole,
  actorMemberId: string,
  invite: { invitedByMemberId: string; role: MemberRole },
): boolean {
  if (actorRole === 'OWNER') return true;
  if (actorRole !== 'ADMIN') return false;
  if (invite.invitedByMemberId === actorMemberId) return true;
  return invite.role === 'MEMBER';
}

export function canRemoveMember(
  actorRole: MemberRole,
  targetRole: MemberRole,
): boolean {
  if (targetRole === 'OWNER') return false;
  if (actorRole === 'OWNER') return targetRole === 'ADMIN' || targetRole === 'MEMBER';
  if (actorRole === 'ADMIN') return targetRole === 'MEMBER';
  return false;
}
