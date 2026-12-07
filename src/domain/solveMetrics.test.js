import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSolveMetrics } from './solveMetrics.js';

const solve = { ms: 2000, count: 4, moves: [{ t: 0 }, { t: 200 }, { t: 400 }, { t: 2000 }] };

test('calculates TPS and subtracts only pauses beyond 300 ms', () => {
  assert.deepEqual(calculateSolveMetrics(solve), { tps: 2, fluency: 35 });
});

test('continuous moves produce full fluency', () => {
  assert.equal(calculateSolveMetrics({ ms: 600, count: 3, moves: [{ t: 0 }, { t: 300 }, { t: 600 }] }).fluency, 100);
});

test('missing timing data and manual or zero-time solves are handled safely', () => {
  assert.deepEqual(calculateSolveMetrics({ ...solve, manual: true }), { tps: null, fluency: null });
  assert.deepEqual(calculateSolveMetrics({ ...solve, ms: 0 }), { tps: null, fluency: null });
  assert.deepEqual(calculateSolveMetrics({ ...solve, moves: [{ t: 0 }, { t: 0 }] }), { tps: 2, fluency: null });
  assert.equal(calculateSolveMetrics({ ...solve, moves: [{ t: 300 }, { t: 200 }] }).fluency, null);
});
