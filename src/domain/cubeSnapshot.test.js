import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';
import { isValidCubeSnapshot } from './cubeSnapshot.js';

test('accepts real cube positions, rejects incomplete and impossible positions', () => {
  let position = SOLVED_FACELETS;
  for (const move of ['R', 'U2', "F'", 'L', 'B2', 'D', 'R2']) {
    position = applyFaceletMove(position, move);
    assert.equal(isValidCubeSnapshot(position), true, move);
  }
  assert.equal(isValidCubeSnapshot(position.slice(0, 53)), false);
  assert.equal(isValidCubeSnapshot(position.replace('R', 'X')), false);
  const flippedEdge = [...SOLVED_FACELETS];
  [flippedEdge[5], flippedEdge[10]] = [flippedEdge[10], flippedEdge[5]];
  assert.equal(isValidCubeSnapshot(flippedEdge.join('')), false);
  const swappedEdges = [...SOLVED_FACELETS];
  [swappedEdges[10], swappedEdges[19]] = [swappedEdges[19], swappedEdges[10]];
  assert.equal(isValidCubeSnapshot(swappedEdges.join('')), false);
});
