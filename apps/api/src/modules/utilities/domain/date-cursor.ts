/** Keyset cursor over `(date DESC, id DESC)` for bill and payment lists. */
export type DateCursor = { date: string; id: string };

export function encodeDateCursor(cursor: DateCursor): string {
  return Buffer.from(JSON.stringify([cursor.date, cursor.id]), 'utf8').toString('base64url');
}

export function decodeDateCursor(raw: string): DateCursor | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (!Array.isArray(parsed) || parsed.length !== 2) return null;
    const [date, id] = parsed as unknown[];
    if (
      typeof date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      typeof id !== 'string' ||
      !/^[0-9a-f-]{36}$/i.test(id)
    ) {
      return null;
    }
    return { date, id };
  } catch {
    return null;
  }
}
