import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCubeEventMove } from './cubeEventMove.js';
import { applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';

test('normalizes received slice and face moves without interpreting wide turns as face turns', () => {
  for (const face of 'MES') {
    for (const [suffix, expected] of [['', ''], ["'", "'"], ['2', '2'], ["2'", '2'], ['3', "'"], ["3'", '']]) {
      assert.equal(normalizeCubeEventMove(face + suffix), face + expected);
      assert.equal(normalizeCubeEventMove(face.toLowerCase() + suffix), face + expected);
    }
  }
  assert.equal(normalizeCubeEventMove('R3'), "R'");
  assert.equal(normalizeCubeEventMove('r'), null);
  assert.equal(normalizeCubeEventMove('Rw'), null);
  assert.equal(normalizeCubeEventMove('x'), null);
  assert.equal(normalizeCubeEventMove('bad'), null);
});

test('normalized slice turns preserve cube state for inverses and double turns', () => {
  for (const face of 'MES') {
    const turn = normalizeCubeEventMove(face);
    const inverse = normalizeCubeEventMove(`${face}3`);
    const twice = normalizeCubeEventMove(`${face}2'`);
    assert.equal(applyFaceletMove(applyFaceletMove(SOLVED_FACELETS, turn), inverse), SOLVED_FACELETS);
    assert.equal(applyFaceletMove(SOLVED_FACELETS, twice), applyFaceletMove(applyFaceletMove(SOLVED_FACELETS, turn), turn));
  }
});
