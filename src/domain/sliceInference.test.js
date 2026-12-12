import test from 'node:test';
import assert from 'node:assert/strict';
import { inferSlicePair } from './sliceInference.js';
import { groupStageMoves } from './reconstruction.js';
import { createScrambleTracker, advanceScrambleTracker, describeScramble } from './scramble.js';
import { applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';

test('recognizes opposite-face pairs within five milliseconds conservatively', () => {
  for (const [a, b, result] of [["R'",'L','M'], ['R',"L'","M'"], ["U'",'D','E'], ['U',"D'","E'"], ['F',"B'",'S'], ["F'",'B',"S'"], ['R2','L2','M2']]) {
    const first = { m:a, t:100 }, second = { m:b, t:101 };
    assert.equal(inferSlicePair(first, second), result);
    assert.equal(inferSlicePair({ ...second, t:100 }, { ...first, t:101 }), result);
    assert.equal(inferSlicePair(first, { ...second, t:100 }), result);
    assert.equal(inferSlicePair(first, { ...second, t:105 }), result);
    assert.equal(inferSlicePair(first, { ...second, t:106 }), null);
    assert.equal(inferSlicePair(first, { ...second, t:99 }), null);
    assert.equal(inferSlicePair(first, { ...second, approximate:true }), null);
  }
  assert.equal(inferSlicePair({m:'R',t:1}, {m:'L',t:2}), null);
  assert.equal(inferSlicePair({m:'L'}, {m:"R'"}), null);
});

test('a wide move and its inverse leave scramble tracking consistent', () => {
  for (const move of 'urfdlb') {
    let tracker = createScrambleTracker('R U');
    let state = applyFaceletMove(SOLVED_FACELETS, move);
    tracker = advanceScrambleTracker(tracker, move, state);
    assert.equal(describeScramble(tracker).wrong, true);
    state = applyFaceletMove(state, `${move}'`);
    tracker = advanceScrambleTracker(tracker, `${move}'`, state);
    assert.equal(state, SOLVED_FACELETS);
    assert.equal(describeScramble(tracker).wrong, false);
  }
});

test('inferred pairs do not cross stage boundaries or alter original moves', () => {
  const moves = [{m:"R'",t:5},{m:'L',t:6}];
  assert.equal(groupStageMoves(moves, 0, 1, {inferSlices:true})[0].label, "R'");
  const grouped = groupStageMoves(moves, 0, 2, {inferSlices:true});
  assert.equal(grouped[0].label, 'M');
  assert.deepEqual(grouped[0].physicalMoves, ["R'",'L']);
  assert.deepEqual(moves.map(move => move.m), ["R'",'L']);
});
