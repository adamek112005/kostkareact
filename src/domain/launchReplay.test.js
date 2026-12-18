import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';
import { launchReplay, launchStart, launchDuration } from './launchReplay.js';

test('opening playback performs all 32 turns and solves with fixed center colors', () => {
  assert.equal(launchReplay.length, 32);
  assert.equal(launchDuration, 2510);
  assert.equal(launchReplay[0].rotationDegrees, -90);
  assert.equal(launchReplay[1].rotationDegrees, 90);
  let state = launchStart, timestamp = 0;
  for (const turn of launchReplay) {
    assert.equal(turn.before, state);
    assert.ok(turn.endMs > timestamp);
    assert.equal(turn.before[22], 'F');
    assert.equal(turn.before[31], 'D');
    state = applyFaceletMove(state, turn.move);
    assert.equal(state, turn.after);
    timestamp = turn.endMs;
  }
  assert.equal(state, SOLVED_FACELETS);
});
