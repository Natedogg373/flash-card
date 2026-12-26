import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMasteryLevel,
  addAttempt,
  nextIntervalDays,
  applySpacedRepetition,
  getSuccessRate,
  REVIEW_INTERVALS,
} from '../services/progress';
import type { Flashcard, Attempt, StudyDirection } from '../types';

function card(overrides: Partial<Flashcard> = {}): Flashcard {
  return {
    id: 'c1',
    englishWord: 'to have',
    spanishWord: 'tener',
    pileId: 'p1',
    attempts: [],
    createdAt: new Date('2026-01-01').toISOString(),
    ...overrides,
  };
}

function attempts(count: number, success: boolean, direction: StudyDirection = 'en-to-es'): Attempt[] {
  return Array.from({ length: count }, (_, i) => ({
    timestamp: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
    success,
    direction,
  }));
}

describe('calculateMasteryLevel', () => {
  it('does not mark 1/1 as mastered', () => {
    const c = card({ attempts: attempts(1, true) });
    assert.notEqual(calculateMasteryLevel(c), 'mastered');
    assert.equal(calculateMasteryLevel(c), 'understanding');
  });

  it('marks 5+ consecutive correct as mastered', () => {
    const c = card({ attempts: attempts(5, true) });
    assert.equal(calculateMasteryLevel(c), 'mastered');
  });

  it('marks 9/10 recent success as mastered', () => {
    const mixed = [...attempts(1, false), ...attempts(9, true)];
    const c = card({ attempts: mixed });
    assert.equal(calculateMasteryLevel(c), 'mastered');
  });

  it('treats markedKnown as mastered even with 0 attempts', () => {
    const c = card({ markedKnown: true, attempts: [] });
    assert.equal(calculateMasteryLevel(c), 'mastered');
  });

  it('keeps 3/5 (60%) as understanding, not mastered', () => {
    const mixed = [
      ...attempts(2, false),
      ...attempts(3, true),
    ];
    const c = card({ attempts: mixed });
    assert.equal(calculateMasteryLevel(c), 'understanding');
  });

  it('computes EN→ES and ES→EN mastery independently', () => {
    const c = card({
      attempts: [
        ...attempts(5, true, 'en-to-es'),
        ...attempts(5, false, 'es-to-en'),
      ],
    });
    assert.equal(calculateMasteryLevel(c, 'en-to-es'), 'mastered');
    assert.equal(calculateMasteryLevel(c, 'es-to-en'), 'learning');
    assert.notEqual(calculateMasteryLevel(c, 'en-to-es'), calculateMasteryLevel(c, 'es-to-en'));
  });
});

describe('spaced repetition', () => {
  it('advances 1d → 3d → 7d → 14d → 30d on correct', () => {
    let interval: number | undefined;
    const expected = [...REVIEW_INTERVALS];
    for (const days of expected) {
      interval = nextIntervalDays(interval, true);
      assert.equal(interval, days);
    }
    assert.equal(nextIntervalDays(30, true), 30);
  });

  it('resets to 1d on wrong', () => {
    assert.equal(nextIntervalDays(14, false), 1);
    assert.equal(nextIntervalDays(30, false), 1);
  });

  it('sets nextReviewAt to now + intervalDays', () => {
    const now = new Date('2026-06-01T12:00:00.000Z');
    const result = applySpacedRepetition(card({ intervalDays: 1 }), true, now);
    assert.equal(result.intervalDays, 3);
    const next = new Date(result.nextReviewAt!);
    assert.equal(next.toISOString(), '2026-06-04T12:00:00.000Z');
  });

  it('addAttempt records direction and updates schedule', () => {
    const now = new Date('2026-06-01T00:00:00.000Z');
    const updated = addAttempt(card(), true, 'es-to-en', now);
    assert.equal(updated.attempts.length, 1);
    assert.equal(updated.attempts[0].direction, 'es-to-en');
    assert.equal(updated.attempts[0].success, true);
    assert.equal(updated.intervalDays, 1);
    assert.ok(updated.nextReviewAt);
  });
});

describe('success rates by direction', () => {
  it('ignores the other direction when computing production rate', () => {
    const c = card({
      attempts: [
        ...attempts(4, true, 'es-to-en'),
        ...attempts(1, false, 'en-to-es'),
      ],
    });
    assert.equal(getSuccessRate(c, 'en-to-es'), 0);
    assert.equal(getSuccessRate(c, 'es-to-en'), 1);
  });
});
