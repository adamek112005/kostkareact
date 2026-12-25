import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSteps, extractSolveCases } from './cubeEngine.js';
import { crossPairLabel, fullF2lSummary, preparePhaseBreakdown } from './phaseBreakdown.js';
import { getSolveStages } from './solveStages.js';
import { buildReconstruction } from './reconstruction.js';
import { reconstructionStageEdits, reconstructionStageKey } from './reconstructionEdits.js';

test('full F2L sums pair metrics without inferring an extended cross from skips alone', () => {
  const pairs = [1,2,3,4].map(n => ({ kind: 'slot', done: true, time: n * 1000, rec: n * 100, exe: n * 900, turns: n, cum: n * 2000 }));
  assert.deepEqual(fullF2lSummary(pairs), { kind: 'fullF2l', label: 'Full F2L', done: true, skipped: false, time: 10000, rec: 1000, exe: 9000, turns: 10, cum: 8000, tps: 1 });
  assert.equal(crossPairLabel(pairs), null);
  const one = pairs.map((pair, i) => i === 0 ? { kind:'slot', done:true, skipped:true, cum:0 } : pair);
  assert.equal(crossPairLabel(one), null);
  assert.equal(fullF2lSummary(one).time, 9000);
  const two = one.map((pair, i) => i === 1 ? { kind:'slot', done:true, skipped:true, cum:0 } : pair);
  assert.equal(crossPairLabel(two), null);
  assert.equal(fullF2lSummary(two).turns, 7);
  assert.equal(fullF2lSummary(pairs.slice(0, 3)).done, false);
  assert.equal(crossPairLabel(pairs.slice(0, 3)), null);
});

function replayCross(setup) {
  const scramble = setup + ' D';
  const moves = scramble.split(' ').reverse().map((turn, i) => ({
    m: turn.endsWith("'") ? turn[0] : turn + "'", t: i * 100,
  }));
  const result = analyzeSteps({ scramble, moves });
  assert.equal(result.crossColor, 'yellow');
  assert.equal(result.steps[0].moveEnd, 1);
  return result.steps;
}

test('only pairs in their correct slots at cross completion count toward XCross', () => {
  const setup = ['U', "R U R'", "L' U L", "R' U R", "L U L'"];
  for (const label of [null, 'XCross', 'XXCross', 'XXXCross', 'XXXXCross']) {
    assert.equal(crossPairLabel(replayCross(setup.join(' '))), label);
    setup.pop();
  }
});

test('later simultaneous pair finishes after a D offset do not inflate the cross', () => {
  const plain = replayCross("U D R U R' R U R' D' R' U R L U L'");
  assert.deepEqual(plain.slice(1, 5).map(step => step.moveEnd), [4, 7, 15, 15]);
  assert.equal(plain[4].skipped, true);
  assert.equal(crossPairLabel(plain), null);
  const extended = replayCross("U D R U R' R U R' D' R U R' R' U R");
  assert.equal(crossPairLabel(extended), 'XCross');
});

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
  assert.equal(analysis.displayTime, '3.00s+');
  assert.equal(analysis.steps[0].time, 1000);
  assert.equal(analysis.plus2, true);
  assert.equal(analysis.fluency, null);
});

test('final AUF goes to OLL on a PLL skip, even when OLL itself was skipped', () => {
  const moves = [{ m: "R'", t: 1000 }, { m: 'U', t: 1500 }];
  const result = analyzeSteps({ scramble: "U' R", moves });
  const pll = result.steps.find(step => step.kind === 'pll');
  const auf = result.steps.find(step => step.kind === 'auf');
  assert.equal(pll.done, true);
  assert.equal(auf.done, true);
  assert.ok(auf.turns > 0);
  const analysis = preparePhaseBreakdown(result, { time: 1.5, ms: 1500, count: 2 }, moves);
  const combinedOll = analysis.steps.find(step => step.kind === 'oll');
  const combinedPll = analysis.steps.find(step => step.kind === 'pll');
  assert.equal(combinedOll.time, auf.time);
  assert.equal(combinedOll.turns, auf.turns);
  assert.equal(combinedOll.caseId, 'skip');
  assert.equal(combinedPll.time, 0);
  assert.equal(combinedPll.skipped, true);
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
  const chart = getSolveStages(solve);
  assert.equal(chart.stages.reduce((sum, time) => sum + time, 0), 1480);
  assert.equal(chart.stages.length, 4);
  assert.deepEqual(chart.stages.slice(2), [1480, 0]);
  assert.equal(chart.pairs.length, 4);
  assert.equal(chart.pairs.reduce((sum, time) => sum + time, 0), chart.stages[1]);
});

test('a real OLL with PLL skip assigns final AUF once in case totals, chart and reconstruction', () => {
  const moves = "R U R' U R U2 R' U".split(' ').map((m, i) => ({ m, t: 200 + i * 100 }));
  const solve = { scramble: "U' R U2 R' U' R U' R'", moves, ms: 900, time: .9 };
  const chart = getSolveStages(solve);
  assert.deepEqual(chart.stages.slice(2), [900, 0]);
  assert.deepEqual(extractSolveCases(solve).o, [27, 900, 8]);
  assert.deepEqual(extractSolveCases(solve).p, ['skip', 0, 0]);
  const data = buildReconstruction(solve);
  const ollIndex = data.stages.findIndex(stage => stage.kind === 'oll');
  const pllIndex = data.stages.findIndex(stage => stage.kind === 'pll');
  const oll = data.stages[ollIndex], pll = data.stages[pllIndex];
  assert.deepEqual([oll.start, oll.end, pll.start, pll.end], [0, 8, 8, 8]);
  const ollKey = reconstructionStageKey(oll, ollIndex), pllKey = reconstructionStageKey(pll, pllIndex);
  assert.deepEqual(reconstructionStageEdits({ version: 1, stages: { [ollKey]: 'R U', [pllKey]: "U'" } }, data), { [ollKey]: "R U U'" });
  const stored = { [ollKey]: "R U U'" };
  assert.deepEqual(reconstructionStageEdits({ version: 2, stages: stored }, data), stored);
});

test('F2L movement is retained for OLL and PLL boundaries without calculating its statistics', () => {
  const scramble = "R U R' U2 R U R' U' R U R'";
  const moves = ['R', "U'", "R'", 'U', 'R', "U'", "R'", 'U2', 'R', "U'", "R'"].map((m, index) => ({m, t:(index + 1) * 100}));
  const solve = { scramble, moves, time:1.1, ms:1100 };
  const result = analyzeSteps(solve, { f2lMetrics:false });
  assert.ok(result.steps.some(step => step.kind === 'slot' && step.statsUnavailable));
  assert.ok(result.steps.filter(step => step.kind === 'slot').every(step => step.caseId === undefined && step.time === undefined && step.turns === undefined));
  assert.equal(result.total.rec, null);
  assert.equal(result.total.exe, null);
  assert.equal(result.total.time, 1100);
  assert.deepEqual(extractSolveCases(solve).f, []);
  const chart = getSolveStages(solve);
  if (chart) { assert.equal(chart.stages.length, 4); assert.equal(chart.pairs.length, 4); }
});
