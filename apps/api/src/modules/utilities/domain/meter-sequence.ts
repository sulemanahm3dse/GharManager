import { compareScaled, fromScaled, toScaled } from './decimal';

export type ReadingPoint = {
  readingDate: string;
  readingValue: string;
  isReset: boolean;
};

export type SequenceConflict = { side: 'previous' | 'next'; reading: ReadingPoint };

/**
 * BR-UTL-11: a non-reset reading is at least the previous one; a reading is at most the next one
 * unless the next one is a reset. A reset starts a new baseline and skips the lower bound.
 */
export function readingSequenceConflict(
  candidate: { readingValue: string; isReset: boolean },
  previous: ReadingPoint | null,
  next: ReadingPoint | null,
): SequenceConflict | null {
  if (!candidate.isReset && previous && compareScaled(candidate.readingValue, previous.readingValue, 3) < 0) {
    return { side: 'previous', reading: previous };
  }
  if (next && !next.isReset && compareScaled(candidate.readingValue, next.readingValue, 3) > 0) {
    return { side: 'next', reading: next };
  }
  return null;
}

/** Derived, never stored; unknown across a reset. */
export function consumptionSince(current: ReadingPoint, previous: ReadingPoint | null): string | null {
  if (!previous || current.isReset) return null;
  return fromScaled(toScaled(current.readingValue, 3) - toScaled(previous.readingValue, 3), 3);
}
