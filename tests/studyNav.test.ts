import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { subscribeExitStudy, exitStudySession } from '../utils/studyNav';

describe('studyNav', () => {
  it('notifies subscribers so Home can leave a study session', () => {
    let calls = 0;
    const unsubscribe = subscribeExitStudy(() => {
      calls += 1;
    });
    exitStudySession();
    assert.equal(calls, 1);
    unsubscribe();
    exitStudySession();
    assert.equal(calls, 1);
  });
});
