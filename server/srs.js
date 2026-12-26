'use strict';

const REVIEW_INTERVALS = [1, 3, 7, 14, 30];
const MIN_ATTEMPTS_FOR_MASTERED = 5;
const MASTERED_SUCCESS_RATE = 0.9;
const MAX_ATTEMPTS_PER_DIRECTION = 10;

function attemptsForDirection(flashcard, direction) {
  const attempts = flashcard.attempts || [];
  const filtered = direction
    ? attempts.filter((a) => a.direction === direction)
    : attempts;
  return filtered.slice(-MAX_ATTEMPTS_PER_DIRECTION);
}

function calculateMasteryLevel(flashcard, direction) {
  if (flashcard.markedKnown) return 'mastered';
  const attempts = attemptsForDirection(flashcard, direction);
  if (attempts.length === 0) return 'learning';
  const successCount = attempts.filter((a) => a.success).length;
  const successRate = successCount / attempts.length;
  if (attempts.length >= MIN_ATTEMPTS_FOR_MASTERED && successRate >= MASTERED_SUCCESS_RATE) {
    return 'mastered';
  }
  if (successRate >= 0.6) return 'understanding';
  return 'learning';
}

function nextIntervalDays(currentIntervalDays, success) {
  if (!success) return REVIEW_INTERVALS[0];
  const current = currentIntervalDays ?? 0;
  if (current <= 0) return REVIEW_INTERVALS[0];
  const exactIndex = REVIEW_INTERVALS.indexOf(current);
  if (exactIndex >= 0) {
    return REVIEW_INTERVALS[Math.min(exactIndex + 1, REVIEW_INTERVALS.length - 1)];
  }
  const next = REVIEW_INTERVALS.find((interval) => interval > current);
  return next ?? REVIEW_INTERVALS[REVIEW_INTERVALS.length - 1];
}

function applySpacedRepetition(flashcard, success, now = new Date()) {
  const intervalDays = nextIntervalDays(flashcard.intervalDays, success);
  let easeFactor = flashcard.easeFactor ?? 2.5;
  easeFactor = success ? Math.min(2.8, easeFactor + 0.1) : Math.max(1.3, easeFactor - 0.2);
  const next = new Date(now.getTime());
  next.setDate(next.getDate() + intervalDays);
  return {
    intervalDays,
    easeFactor,
    nextReviewAt: next.toISOString(),
    updatedAt: now.toISOString(),
  };
}

function computeStats(flashcards, now = new Date()) {
  const stats = {
    total: flashcards.length,
    mastered: 0,
    understanding: 0,
    learning: 0,
    dueToday: 0,
    known: 0,
  };
  for (const card of flashcards) {
    const mastery = calculateMasteryLevel(card);
    stats[mastery] += 1;
    if (card.markedKnown) stats.known += 1;
    const due =
      !card.markedKnown &&
      (!card.nextReviewAt || new Date(card.nextReviewAt).getTime() <= now.getTime());
    if (due) stats.dueToday += 1;
  }
  return stats;
}

module.exports = {
  REVIEW_INTERVALS,
  MIN_ATTEMPTS_FOR_MASTERED,
  MASTERED_SUCCESS_RATE,
  calculateMasteryLevel,
  nextIntervalDays,
  applySpacedRepetition,
  computeStats,
};
