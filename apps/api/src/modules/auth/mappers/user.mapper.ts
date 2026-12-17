import { type User } from '@prisma/client';
import { type UserPublic } from '@gharmanager/shared';

export function toUserPublic(user: User): UserPublic {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    emailVerified: Boolean(user.emailVerifiedAt),
    locale: user.locale,
    phone: user.phone,
    status: user.status,
  };
}
