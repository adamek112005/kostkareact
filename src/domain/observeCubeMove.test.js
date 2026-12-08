import test from 'node:test';
import assert from 'node:assert/strict';
import { SOLVED_FACELETS, applyFaceletMove } from './cubeEngine.js';
import { observeCubeMove } from './observeCubeMove.js';

test('moves still update the model and notify listeners while reset is required', () => {
  const state = { facelets: SOLVED_FACELETS, phase: 'scrambling', needsReset: true };
  const events = [];
  assert.equal(observeCubeMove(state, 'R', 10, [event => events.push(event)]), false);
  assert.equal(observeCubeMove(state, 'U2', 20, [event => events.push(event)]), false);
  assert.equal(state.facelets, applyFaceletMove(applyFaceletMove(SOLVED_FACELETS, 'R'), 'U2'));
  assert.deepEqual(events.map(event => event.move), ['R', 'U2']);
  assert.equal(state.phase, 'scrambling');
  assert.equal(state.lastMoveAt, 20);
});
test('interrupted solves stay paused while moves remain visible; normal moves can advance', () => {
  const state = { facelets: SOLVED_FACELETS, phase: 'interrupted', needsReset: false };
  assert.equal(observeCubeMove(state, "M'", 30, []), false);
  assert.equal(state.facelets, applyFaceletMove(SOLVED_FACELETS, "M'"));
  state.phase = 'scrambling';
  assert.equal(observeCubeMove(state, 'M', 40, []), true);
  assert.equal(state.facelets, SOLVED_FACELETS);
});
