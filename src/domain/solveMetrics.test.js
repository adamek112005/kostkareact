import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSolveMetrics } from './solveMetrics.js';
import { analyzeTimedSolve, fluencyPercentage } from './solveAnalysis.js';

const solve = { scramble: "U' R", time: 1.48, ms: 1480, count: 2, moves: [{ m: "R'", t: 0 }, { m: 'U', t: 1500 }] };

test('fluency is time excluding recognition divided by total time, with older timestamps normalized', () => {
  const analysis = analyzeTimedSolve(solve);
  assert.equal(analysis.complete, true);
  assert.equal(analysis.result.total.time, 1480);
  const expected = Math.round(100 * (1 - analysis.result.total.rec / 1480));
  assert.equal(calculateSolveMetrics(solve).fluency, expected);
  assert.equal(calculateSolveMetrics(solve).tps, 2 / 1.48);
  assert.equal(analysis.moves.at(-1).t, 1500);
});

test('fluency excludes recognition and is unavailable for incomplete data', () => {
  assert.equal(fluencyPercentage({ total: { rec: 2000, time: 10000 } }, true), 80);
  assert.equal(fluencyPercentage({ total: { rec: 2000, time: 10000 } }, false), null);
});

test('manual, missing and incomplete move data are handled safely', () => {
  assert.deepEqual(calculateSolveMetrics({ ...solve, manual: true }), { tps: null, fluency: null });
  assert.deepEqual(calculateSolveMetrics({ ...solve, ms: 0, time: 0 }), { tps: null, fluency: null });
  assert.equal(calculateSolveMetrics({ ...solve, moves: [{ m: "R'", t: 1000 }] }).fluency, null);
  assert.equal(calculateSolveMetrics({ ...solve, dnf: true }).fluency, null);
});

test('older compact timed moves also provide fluency', () => {
  assert.equal(calculateSolveMetrics({ ...solve, moves: "R'@0 U@1500" }).fluency, calculateSolveMetrics(solve).fluency);
});
