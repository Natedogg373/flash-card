import { Flashcard, MasteryLevel, Attempt, StudyDirection } from '../types';

/** Leitner / simplified SM-2 intervals in days. */
export const REVIEW_INTERVALS = [1, 3, 7, 14, 30] as const;

export const MIN_ATTEMPTS_FOR_MASTERED = 5;
export const MASTERED_SUCCESS_RATE = 0.9;

const MAX_ATTEMPTS_PER_DIRECTION = 10;

export function attemptsForDirection(
  flashcard: Flashcard,
  direction?: StudyDirection
): Attempt[] {
  const attempts = flashcard.attempts || [];
  const filtered = direction
    ? attempts.filter((a) => a.direction === direction)
    : attempts;
  return filtered.slice(-MAX_ATTEMPTS_PER_DIRECTION);
}

export const calculateMasteryLevel = (
  flashcard: Flashcard,
  direction?: StudyDirection
): MasteryLevel => {
  if (flashcard.markedKnown) {
    return 'mastered';
  }

  const attempts = attemptsForDirection(flashcard, direction);

  if (attempts.length === 0) {
    return 'learning';
  }

  const successCount = attempts.filter((a) => a.success).length;
  const successRate = successCount / attempts.length;

  // Require a real sample: 1/1 must not count as mastered.
  if (
    attempts.length >= MIN_ATTEMPTS_FOR_MASTERED &&
    successRate >= MASTERED_SUCCESS_RATE
  ) {
    return 'mastered';
  }

  if (successRate >= 0.6) {
    return 'understanding';
  }

  return 'learning';
};

export function nextIntervalDays(currentIntervalDays: number | undefined, success: boolean): number {
  if (!success) {
    return REVIEW_INTERVALS[0];
  }

  const current = currentIntervalDays ?? 0;
  if (current <= 0) {
    return REVIEW_INTERVALS[0];
  }

  const exactIndex = REVIEW_INTERVALS.indexOf(current as (typeof REVIEW_INTERVALS)[number]);
  if (exactIndex >= 0) {
    return REVIEW_INTERVALS[Math.min(exactIndex + 1, REVIEW_INTERVALS.length - 1)];
  }

  const next = REVIEW_INTERVALS.find((interval) => interval > current);
  return next ?? REVIEW_INTERVALS[REVIEW_INTERVALS.length - 1];
}

export function applySpacedRepetition(
  flashcard: Flashcard,
  success: boolean,
  now: Date = new Date()
): Pick<Flashcard, 'intervalDays' | 'easeFactor' | 'nextReviewAt' | 'updatedAt'> {
  const intervalDays = nextIntervalDays(flashcard.intervalDays, success);
  let easeFactor = flashcard.easeFactor ?? 2.5;
  if (success) {
    easeFactor = Math.min(2.8, easeFactor + 0.1);
  } else {
    easeFactor = Math.max(1.3, easeFactor - 0.2);
  }

  const next = new Date(now.getTime());
  next.setDate(next.getDate() + intervalDays);

  return {
    intervalDays,
    easeFactor,
    nextReviewAt: next.toISOString(),
    updatedAt: now.toISOString(),
  };
}

function trimAttempts(attempts: Attempt[]): Attempt[] {
  const byDirection: Record<StudyDirection, Attempt[]> = {
    'en-to-es': [],
    'es-to-en': [],
  };

  for (const attempt of attempts) {
    const dir = attempt.direction === 'es-to-en' ? 'es-to-en' : 'en-to-es';
    byDirection[dir].push(attempt);
  }

  return [
    ...byDirection['en-to-es'].slice(-MAX_ATTEMPTS_PER_DIRECTION),
    ...byDirection['es-to-en'].slice(-MAX_ATTEMPTS_PER_DIRECTION),
  ].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
}

export const addAttempt = (
  flashcard: Flashcard,
  success: boolean,
  direction: StudyDirection,
  now: Date = new Date()
): Flashcard => {
  const newAttempt: Attempt = {
    timestamp: now,
    success,
    direction,
  };

  const attempts = trimAttempts([...(flashcard.attempts || []), newAttempt]);
  const schedule = applySpacedRepetition(flashcard, success, now);

  return {
    ...flashcard,
    ...schedule,
    attempts,
  };
};

export const getSuccessRate = (
  flashcard: Flashcard,
  direction?: StudyDirection
): number => {
  const attempts = attemptsForDirection(flashcard, direction);
  if (attempts.length === 0) return 0;
  const successCount = attempts.filter((a) => a.success).length;
  return successCount / attempts.length;
};

export const getSuccessCount = (
  flashcard: Flashcard,
  direction?: StudyDirection
): number => {
  const attempts = attemptsForDirection(flashcard, direction);
  return attempts.filter((a) => a.success).length;
};

export const getAttemptCount = (
  flashcard: Flashcard,
  direction?: StudyDirection
): number => attemptsForDirection(flashcard, direction).length;

export function isDue(flashcard: Flashcard, now: Date = new Date()): boolean {
  if (flashcard.markedKnown) return false;
  if (!flashcard.nextReviewAt) return true;
  return new Date(flashcard.nextReviewAt).getTime() <= now.getTime();
}

export function getDueCards(flashcards: Flashcard[], now: Date = new Date()): Flashcard[] {
  return flashcards.filter((card) => isDue(card, now));
}

/** Lowest EN→ES (production) success rate first. Unattempted cards count as 0. */
export function getWeakestProductionCards(
  flashcards: Flashcard[],
  limit = 20
): Flashcard[] {
  return [...flashcards]
    .filter((card) => !card.markedKnown)
    .sort((a, b) => {
      const rateA = getSuccessRate(a, 'en-to-es');
      const rateB = getSuccessRate(b, 'en-to-es');
      if (rateA !== rateB) return rateA - rateB;
      const attemptsA = getAttemptCount(a, 'en-to-es');
      const attemptsB = getAttemptCount(b, 'en-to-es');
      return attemptsA - attemptsB;
    })
    .slice(0, limit);
}

export function getMasteryForActiveDirection(
  flashcard: Flashcard,
  mode: StudyDirection | 'both'
): MasteryLevel {
  if (mode === 'both') {
    return calculateMasteryLevel(flashcard);
  }
  return calculateMasteryLevel(flashcard, mode);
}
