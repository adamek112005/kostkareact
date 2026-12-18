import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareUsageStages, createUsageMatcher } from './algorithmUsage.js';
import { caseOccurrences, summarizeCaseAttempts } from './caseAnalysis.js';

const algorithm = "R U R' U' R' F R2 U' R' U' R U R' F'";
const inverse = text => text.split(' ').reverse().map(move => move.endsWith('2') ? move : move.endsWith("'") ? move.slice(0, -1) : move + "'").join(' ');
const pllWithAuf = { scramble: inverse(algorithm + ' U'), moves: (algorithm + ' U').split(' ').map((m, i) => ({ m, t: 200 + i * 100 })), ms: 1600 };
const pll = solve => prepareUsageStages(solve)?.find(stage => stage.set === 'PLL' && stage.caseId === 'T');

test('T-perm timing includes final AUF for the stage and excludes it from algorithm execution', () => {
  const stage = pll(pllWithAuf);
  assert.ok(stage);
  assert.equal(stage.timing.total, 1600);
  assert.equal(stage.timing.algorithmMs, 1300);
  assert.deepEqual(createUsageMatcher('PLL', { id: 'T', algs: [algorithm] })([stage]), [1]);
});

test('untimed or approximate PLLs still match without supplying a timing sample', () => {
  assert.equal(pll({ ...pllWithAuf, moves: pllWithAuf.moves.map(move => move.m).join(' ') }).timing, null);
  assert.equal(pll({ ...pllWithAuf, moves: pllWithAuf.moves.map((move, i) => i === 4 ? { ...move, approximate: true } : move) }).timing, null);
  assert.equal(pll({ ...pllWithAuf, timingApproximate: true }).timing, null);
  assert.equal(pll({ ...pllWithAuf, manual: true }), undefined);
});

test('case share counts recognized completed attempts and maintains the history numbers', () => {
  const solves = [
    { id: 'a', cases: { o: ['22', 0, 9] } },
    { id: 'b', cases: { o: ['skip', 0, 0] } },
    { id: 'c', cases: { o: [22, 400, 10] }, dnf: true },
    { id: 'd', cases: { o: [27, 600, 8] } },
    { id: 'e', cases: { o: [22, 550, 8] }, manual: true },
    { id: 'f', cases: { o: [22, 500, 9] } },
  ];
  const { attempts, recognized } = caseOccurrences(solves, solves.slice().reverse(), 'OLL', 22);
  assert.equal(recognized, 3);
  assert.deepEqual(attempts.map(x => [x.solve.id, x.number]), [['a', 6], ['f', 1]]);
});

test('medians and progress use timed attempts, while algorithm counts can also include untimed replays', () => {
  const timed = Array.from({ length: 20 }, (_, i) => ({
    timing: { total: i < 10 ? 1000 : 1500, recognition: i < 10 ? 300 : 500, execution: i < 10 ? 700 : 1000, algorithmMs: 650, turns: 9, tps: 10 },
    matches: [1, 0],
  }));
  const summary = summarizeCaseAttempts([{ matches: [0, 1] }, ...timed], 2);
  assert.equal(summary.total, 1250);
  assert.equal(summary.timed, 20);
  assert.deepEqual(summary.progress[0], { metric: 'recognition', previous: 500, latest: 300 });
  assert.deepEqual(summary.variants[1], { count: 1, median: null, timed: 0 });
});
