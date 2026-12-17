import { isWeakPassword } from '@gharmanager/shared';

export function assertStrongPassword(password: string, email?: string): void {
  if (isWeakPassword(password, email)) {
    throw Object.assign(new Error('WEAK_PASSWORD'), { code: 'WEAK_PASSWORD' });
  }
}
