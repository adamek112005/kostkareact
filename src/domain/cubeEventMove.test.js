import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCubeEventMove } from './cubeEventMove.js';
import { applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';

test('normalizes received slice, wide and face moves without changing their layers', () => {
  for (const face of 'MES') {
    for (const [suffix, expected] of [['', ''], ["'", "'"], ['2', '2'], ["2'", '2'], ['3', "'"], ["3'", '']]) {
      assert.equal(normalizeCubeEventMove(face + suffix), face + expected);
      assert.equal(normalizeCubeEventMove(face.toLowerCase() + suffix), face + expected);
    }
  }
  assert.equal(normalizeCubeEventMove('R3'), "R'");
  for (const face of 'URFDLB') {
    assert.equal(normalizeCubeEventMove(`${face}w`), face.toLowerCase());
    assert.equal(normalizeCubeEventMove(`${face}w2`), `${face.toLowerCase()}2`);
    assert.equal(normalizeCubeEventMove(`${face.toLowerCase()}3`), `${face.toLowerCase()}'`);
  }
  assert.equal(normalizeCubeEventMove('x'), null);
  assert.equal(normalizeCubeEventMove('bad'), null);
});

test('wide moves are equivalent to their face and slice components', () => {
  const reference = Array.from({ length: 54 }, (_, i) => String.fromCharCode(0x100 + i)).join('');
  for (const [wide, outer, inner] of [['r','R',"M'"], ['l','L','M'], ['u','U',"E'"], ['d','D','E'], ['f','F','S'], ['b','B',"S'"]]) {
    const components = applyFaceletMove(applyFaceletMove(reference, outer), inner);
    assert.equal(applyFaceletMove(reference, wide), components, wide);
    assert.equal(applyFaceletMove(applyFaceletMove(reference, wide), `${wide}'`), reference, wide);
  }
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
