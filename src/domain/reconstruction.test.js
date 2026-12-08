import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReconstruction, groupStageMoves, replayInterval } from './reconstruction.js';
import { applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';

const sample = { scramble: "U' R", moves: [{ m: "R'", t: 0 }, { m: 'U', t: 1500 }] };
test('stages cover each move exactly once and include AUF in PLL', () => {
  const result = buildReconstruction(sample);
  assert.equal(result.states.length, 3);
  assert.equal(result.states.at(-1), SOLVED_FACELETS);
  assert.deepEqual(result.stages.flatMap(stage => Array.from({ length: stage.end - stage.start }, (_, i) => stage.start + i)), [0, 1]);
  const pll = result.stages.find(stage => stage.label === 'PLL');
  assert.ok(pll);
  assert.equal(pll.end, 2);
  assert.equal(result.stages.some(stage => stage.label === 'AUF'), false);
});
test('supports untimed moves and cuts invalid moves at the trustworthy prefix', () => {
  const result = buildReconstruction({ scramble: 'R', moves: "R' BAD U" });
  assert.deepEqual(result.moves.map(move => move.m), ["R'"]);
  assert.equal(result.hasTiming, false);
  assert.ok(result.warnings.some(warning => warning.includes('invalid move')));
  assert.equal(result.states.at(-1), SOLVED_FACELETS);
});
test('handles middle, double and inverse moves without losing states', () => {
  const result = buildReconstruction({ scramble: 'R2', moves: ['M', 'E2', "S'", 'S', 'E2', "M'", 'R2'] });
  assert.equal(result.states.length, 8);
  assert.equal(result.states.at(-1), SOLVED_FACELETS);
  for (let i = 0; i < result.moves.length; i++) assert.equal(result.states[i + 1], applyFaceletMove(result.states[i], result.moves[i].m));
});
test('manual or malformed data is safe', () => {
  assert.match(buildReconstruction({ scramble: 'R', moves: [] }).error, /unavailable/);
  assert.match(buildReconstruction({ scramble: 'R x', moves: ['R'] }).error, /unsupported/);
  assert.match(buildReconstruction({ moves: ['R'] }).error, /Scramble unavailable/);
});
test('original timing uses recorded gaps and falls back per missing segment', () => {
  const moves = [{ t: 0 }, { t: 1200 }, { t: null }, { t: 2000 }];
  assert.equal(replayInterval(moves, 1, 'original', 2), 600);
  assert.equal(replayInterval(moves, 2, 'original', 1), 400);
  assert.equal(replayInterval(moves, 1, 'even', 0.5), 800);
});
test('groups equal turns into doubles without changing their positions or crossing stages', () => {
  const moves = ['L', 'L', "R'", "R'", 'U', "U'", 'M', 'M'].map(m => ({ m, t: 0 }));
  const grouped = groupStageMoves(moves, 0, moves.length);
  assert.deepEqual(grouped.map(item => item.label), ['L2', 'R2', 'U', "U'", 'M2']);
  assert.deepEqual(grouped.map(item => [item.start, item.end]), [[0, 2], [2, 4], [4, 5], [5, 6], [6, 8]]);
  assert.equal(groupStageMoves(moves, 0, 1)[0].label, 'L');
  assert.equal(groupStageMoves(moves, 1, 2)[0].label, 'L');
});
