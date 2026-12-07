import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';
import { advanceScrambleTracker, createScrambleTracker, describeScramble } from './scramble.js';

function follow(scramble, moves) {
  let tracker = createScrambleTracker(scramble), facelets = SOLVED_FACELETS;
  for (const move of moves) {
    facelets = applyFaceletMove(facelets, move);
    tracker = advanceScrambleTracker(tracker, move, facelets);
  }
  return { tracker, facelets, progress: describeScramble(tracker) };
}

test('wrong direction is reversed and correct scramble can continue', () => {
  const wrong = follow('R U', ["R'"]);
  assert.equal(wrong.progress.wrong, true);
  assert.deepEqual(wrong.progress.undo, ['R']);
  const corrected = follow('R U', ["R'", 'R', 'R', 'U']);
  assert.equal(corrected.progress.complete, true);
});

test('double moves accept either half turn direction as progress', () => {
  for (const move of ['R', "R'"]) {
    const progress = follow('R2 U', [move]).progress;
    assert.equal(progress.wrong, false);
    assert.equal(progress.tokens[0].status, 'partial');
  }
});

test('undo reverses extra moves in the correct order including middle layers', () => {
  const wrong = follow('R U', ['R', 'F', 'M', 'D2']);
  assert.equal(wrong.progress.wrong, true);
  assert.deepEqual(wrong.progress.undo, ['D2', "M'", "F'"]);
  let { tracker, facelets } = wrong;
  for (const move of wrong.progress.undo) {
    facelets = applyFaceletMove(facelets, move);
    tracker = advanceScrambleTracker(tracker, move, facelets);
  }
  const corrected = describeScramble(tracker);
  assert.equal(corrected.wrong, false);
  assert.equal(corrected.tokens[0].status, 'done');
});

test('completed scramble moves stay completed after a wrong move is undone', () => {
  const corrected = follow('R U F L', ['R', 'U', 'B', "B'"]).progress;
  assert.equal(corrected.wrong, false);
  assert.deepEqual(corrected.tokens.map(token => token.status), ['done', 'done', 'current', 'pending']);
});

test('undo preserves correct moves on the same axis as an extra move', () => {
  const wrong = follow("U' R", ["U'", "D'"]);
  assert.equal(wrong.progress.wrong, true);
  assert.deepEqual(wrong.progress.undo, ['D']);
  const corrected = follow("U' R", ["U'", "D'", 'D']).progress;
  assert.equal(corrected.wrong, false);
  assert.deepEqual(corrected.tokens.map(token => token.status), ['done', 'current']);
});

test('undo preserves a partially completed double move on the same axis', () => {
  const wrong = follow('U2 R', ['U', "D'"]);
  assert.deepEqual(wrong.progress.undo, ['D']);
  const corrected = follow('U2 R', ['U', "D'", 'D']).progress;
  assert.equal(corrected.wrong, false);
  assert.equal(corrected.tokens[0].status, 'partial');
});
