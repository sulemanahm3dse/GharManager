import { canGrantRole, canRemoveMember, canRevokeInvite } from './invite-policy';

describe('invite policy', () => {
  it('caps grants by role', () => {
    expect(canGrantRole('OWNER', 'ADMIN')).toBe(true);
    expect(canGrantRole('ADMIN', 'ADMIN')).toBe(false);
    expect(canGrantRole('ADMIN', 'MEMBER')).toBe(true);
    expect(canGrantRole('MEMBER', 'MEMBER')).toBe(false);
  });

  it('restricts removals', () => {
    expect(canRemoveMember('OWNER', 'ADMIN')).toBe(true);
    expect(canRemoveMember('ADMIN', 'MEMBER')).toBe(true);
    expect(canRemoveMember('ADMIN', 'ADMIN')).toBe(false);
    expect(canRemoveMember('OWNER', 'OWNER')).toBe(false);
  });

  it('restricts revoke', () => {
    expect(
      canRevokeInvite('ADMIN', 'm1', { invitedByMemberId: 'm1', role: 'MEMBER' }),
    ).toBe(true);
    expect(
      canRevokeInvite('ADMIN', 'm1', { invitedByMemberId: 'm2', role: 'ADMIN' }),
    ).toBe(false);
  });
});
