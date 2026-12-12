import test from 'node:test';
import assert from 'node:assert/strict';
import { algorithmKey, prepareUsageStages, countUsage, advancedCaseKey, createAdvancedCaseCounter } from './algorithmUsage.js';
import { ADVANCED_F2L_CASES, F2L_CASE_SETUPS, RECOMMENDED_ALGORITHMS } from './recommendedAlgorithms.js';
import { SPEEDCUBEDB_CASES } from './speedcubedbCases.js';

const sune = "R U R' U R U2 R'";
const scramble = "R U2 R' U' R U' R'";
const solve = { id: 'one', scramble, moves: "R U R' U R U U R'".split(' ').map((m, i) => ({ m, t: i * 100 })) };
const invert = text => text.trim().split(/\s+/).reverse().map(move => move.endsWith('2') ? move : move.endsWith("'") ? move.slice(0, -1) : `${move}'`).join(' ');
const isRecordedNotation = value => /^(?:[URFDLBMES](?:2|')?\s*)+$/.test(value);

test('matches a recorded OLL with a double turn split into two quarter turns', () => {
  const stages = prepareUsageStages(solve);
  assert.ok(stages?.some(stage => stage.set === 'OLL' && stage.caseId === 27));
  assert.deepEqual(countUsage(stages, 'OLL', { id: 27, algs: [sune, "R U2 R' U' R U' R'"] }), [1, 0]);
  assert.deepEqual(countUsage(stages, 'OLL', { id: 26, algs: [sune] }), [0]);
});

test('ignores an AUF and recognizes whole-cube rotations', () => {
  assert.equal(algorithmKey(`U ${sune} U'`, 'OLL'), algorithmKey(sune, 'OLL'));
  assert.equal(algorithmKey(`y ${sune} y'`, 'OLL'), algorithmKey(sune, 'OLL'));
  assert.equal(algorithmKey('R R', 'F2L'), algorithmKey('R2', 'F2L'));
  assert.equal(algorithmKey('r', 'F2L'), algorithmKey("R M'", 'F2L'));
  assert.notEqual(algorithmKey("R U R'", 'F2L'), algorithmKey("R U' R'", 'F2L'));
});

test('shares a count when regrips make two displayed variants indistinguishable', () => {
  const stages = prepareUsageStages(solve);
  assert.deepEqual(countUsage(stages, 'OLL', { id: 27, algs: [sune, `y ${sune} y'`] }), [1, 1]);
});

test('does not count incomplete, manual or DNF solves', () => {
  assert.equal(prepareUsageStages({ ...solve, dnf: true }), null);
  assert.equal(prepareUsageStages({ ...solve, moves: [] }), null);
  assert.equal(prepareUsageStages({ ...solve, moves: solve.moves.slice(0, -1) }), null);
  assert.equal(prepareUsageStages({ ...solve, moves: [...solve.moves, { m: 'bad' }] }), null);
});

test('prepares an advanced case from its setup', () => {
  assert.ok(advancedCaseKey("R2 U2 B' D B' D R F2 U2 R B2 R' U2 D2 B2 L F2 R U'"));
  assert.equal(advancedCaseKey('bad'), null);
});

test('a recommended Sune can be attributed without counting another case', () => {
  const stages = prepareUsageStages(solve);
  const item = { id: 27, algs: RECOMMENDED_ALGORITHMS.OLL[27].map(choice => choice.alg) };
  const counts = countUsage(stages, 'OLL', item);
  assert.equal(counts[0], 1);
  assert.equal(counts[2], 1);
});

test('recognizes a recommended PLL in a complete saved solve', () => {
  const item = { id: 'T', algs: RECOMMENDED_ALGORITHMS.PLL.T.map(choice => choice.alg) };
  const alg = item.algs.find(isRecordedNotation);
  assert.ok(alg);
  const moves = alg.split(' ').map((m, i) => ({ m, t: i * 100 }));
  const stages = prepareUsageStages({ scramble: invert(alg), moves });
  assert.ok(countUsage(stages, 'PLL', item).some(Boolean));
});

test('recognizes a standard F2L algorithm in a complete saved solve', () => {
  let matched = false;
  for (let id = 1; id <= 41 && !matched; id++) {
    const item = { id, algs: RECOMMENDED_ALGORITHMS.F2L[id].map(choice => choice.alg) };
    const alg = item.algs.find(isRecordedNotation);
    if (!alg) continue;
    const setup = F2L_CASE_SETUPS[id];
    const moves = `${alg} ${invert(alg)} ${invert(setup)}`.split(' ').map((m, i) => ({ m, t: i * 100 }));
    matched = countUsage(prepareUsageStages({ scramble: setup, moves }), 'F2L', item).some(Boolean);
  }
  assert.equal(matched, true);
});

test('matches an advanced F2L case by both the pair position and moves', () => {
  const item = ADVANCED_F2L_CASES.find(caseItem => caseItem.id === 'advanced-Kf');
  const alg = item.algs.find(isRecordedNotation);
  const moves = `${alg} ${invert(alg)} ${invert(item.setup)}`.split(' ').map((m, i) => ({ m, t: i * 100 }));
  const stages = prepareUsageStages({ scramble: item.setup, moves });
  assert.ok(countUsage(stages, 'F2L', item).some(Boolean));
  const otherCase = ADVANCED_F2L_CASES.find(caseItem => caseItem.id === 'advanced-Pl');
  assert.ok(countUsage(stages, 'F2L', otherCase).every(value => value === 0));
});

test('SpeedCubeDB counters also require the target slot occupants to match', () => {
  const item = SPEEDCUBEDB_CASES.find(caseItem => caseItem.id === 'scdb-2');
  const matchKey = advancedCaseKey(item.setup, true);
  const stage = { set: 'F2L', caseId: 1, key: algorithmKey(item.algs[0], 'F2L'), advancedKeys: [], advancedSpecificKeys: [matchKey] };
  assert.equal(countUsage([stage], 'F2L', item)[0], 1);
  assert.equal(countUsage([{ ...stage, advancedSpecificKeys: [] }], 'F2L', item)[0], 0);
});

test('advanced case counters count positions once per stage independently of algorithm', () => {
  const item = SPEEDCUBEDB_CASES.find(caseItem => caseItem.id === 'scdb-2');
  const key = advancedCaseKey(item.setup, true);
  const counter = createAdvancedCaseCounter([item]);
  const stage = { set: 'F2L', advancedSpecificKeys: [key, key], key: null };
  assert.equal(counter([stage, stage]).get(item.id), 2);
  assert.equal(counter([{ ...stage, set: 'PLL' }]).size, 0);
  assert.equal(counter([{ ...stage, advancedSpecificKeys: [] }]).size, 0);
});

test('advanced case counters use recorded F2L stages and ignore incomplete solves', () => {
  const item = ADVANCED_F2L_CASES.find(caseItem => caseItem.id === 'advanced-Kf');
  const alg = item.algs.find(isRecordedNotation);
  const moves = `${alg} ${invert(alg)} ${invert(item.setup)}`.split(' ').map((m, i) => ({ m, t: i * 100 }));
  const counter = createAdvancedCaseCounter([item]);
  const recorded = { scramble: item.setup, moves };
  assert.ok(counter(prepareUsageStages(recorded)).get(item.id) > 0);
  assert.equal(counter(prepareUsageStages({ ...recorded, dnf: true })).size, 0);
  assert.equal(counter(prepareUsageStages({ ...recorded, moves: [] })).size, 0);
});
