const COMMON = new Set(
  [
    'password',
    'password123',
    'password1234',
    '1234567890',
    'qwertyuiop',
    'abcdefghij',
    'letmein123',
    'welcome123',
    'admin12345',
    'iloveyou12',
    'gharmanager',
    'pakistan123',
  ].map((p) => p.toLowerCase()),
);

export function isWeakPassword(password: string, email?: string): boolean {
  if (password.length < 10 || password.length > 128) return true;
  if (COMMON.has(password.toLowerCase())) return true;
  if (email) {
    const local = email.split('@')[0]?.toLowerCase();
    if (local && local.length >= 3 && password.toLowerCase().includes(local)) {
      return true;
    }
  }
  return false;
}
