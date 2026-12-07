import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSteps } from './cubeEngine.js';
import { preparePhaseBreakdown } from './phaseBreakdown.js';
import { getSolveStages } from './solveStages.js';

test('uses saved solve time while combining AUF time and turns with PLL', () => {
  const result = {
    steps: [
      { kind: 'pll', done: true, time: 800, rec: 100, exe: 700, cum: 6220, turns: 4 },
      { kind: 'auf', done: true, time: 400, rec: 100, exe: 300, cum: 6620, turns: 1 },
    ],
    total: { time: 6620, rec: 2100, exe: 4520, turns: 5, tps: 5 / 6.62 },
  };
  const moves = [{ m: 'R', t: 0 }, { m: 'U', t: 6620 }];
  const analysis = preparePhaseBreakdown(result, { time: 6.66, ms: 6660, count: 5 }, moves);
  assert.equal(analysis.displayTime, '6.66s');
  assert.equal(analysis.timeDifference, 40);
  assert.equal(analysis.steps.length, 1);
  assert.equal(analysis.steps[0].time, 1200);
  assert.equal(analysis.steps[0].cum, 6620);
  assert.equal(analysis.steps[0].turns, 5);
  assert.equal(analysis.total.time, 6620);
  assert.equal(result.steps.length, 2);
});

test('penalty affects displayed time without being added to PLL or stage times', () => {
  const result = { steps: [{ kind: 'pll', done: true, time: 1000, turns: 1 }], total: { time: 1000 } };
  const analysis = preparePhaseBreakdown(result, { time: 1, ms: 1000, plus2: true }, [{ m: 'R', t: 1000 }]);
  assert.equal(analysis.displayTime, '3.00+s');
  assert.equal(analysis.steps[0].time, 1000);
  assert.equal(analysis.plus2, true);
  assert.equal(analysis.fluency, null);
});

test('real solve analysis preserves AUF in the combined final stage', () => {
  const moves = [{ m: "R'", t: 1000 }, { m: 'U', t: 1500 }];
  const result = analyzeSteps({ scramble: "U' R", moves });
  const pll = result.steps.find(step => step.kind === 'pll');
  const auf = result.steps.find(step => step.kind === 'auf');
  assert.equal(pll.done, true);
  assert.equal(auf.done, true);
  assert.ok(auf.turns > 0);
  const analysis = preparePhaseBreakdown(result, { time: 1.5, ms: 1500, count: 2 }, moves);
  const combined = analysis.steps.find(step => step.kind === 'pll');
  assert.equal(combined.time, (pll.time ?? 0) + auf.time);
  assert.equal(combined.turns, (pll.turns ?? 0) + auf.turns);
});

test('complete old solve adjusts all stage boundaries and AUF to the saved time', () => {
  const moves = [{ m: "R'", t: 0 }, { m: 'U', t: 1500 }];
  const solve = { scramble: "U' R", time: 1.48, ms: 1480, count: 2, moves };
  const result = analyzeSteps(solve);
  const analysis = preparePhaseBreakdown(result, solve, moves);
  const pll = analysis.steps.find(step => step.kind === 'pll');
  assert.equal(analysis.total.time, 1480);
  assert.equal(analysis.timeDifference, 0);
  assert.equal(pll.cum, 1480);
  assert.equal(analysis.total.rec + analysis.total.exe, 1480);
  assert.ok(Number.isFinite(analysis.fluency));
  assert.equal(moves[1].t, 1500);
  assert.equal(getSolveStages(solve).stages.reduce((sum, time) => sum + time, 0), 1480);
});
