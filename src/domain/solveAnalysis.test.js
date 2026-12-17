import test from 'node:test';
import assert from 'node:assert/strict';
import { readTimedMoves } from './solveAnalysis.js';

test('timed analysis accepts wide moves, triple and quadruple turns without losing times', () => {
  assert.deepEqual(readTimedMoves({ moves: [{ m: 'U3', t: 0 }, { m: 'U4', t: 10 }, { m: 'Rw', t: 20 }, { m: 'm2', t: 30 }] }), [
    { m: "U'", t: 0 }, { m: 'U4', t: 10 }, { m: 'r', t: 20 }, { m: 'M2', t: 30 },
  ]);
});
