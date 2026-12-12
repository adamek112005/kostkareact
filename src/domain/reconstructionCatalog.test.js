import test from 'node:test';
import assert from 'node:assert/strict';
import { matchRecordedAlgorithm, catalogInterpretations, consensusRotations } from './reconstructionCatalog.js';
import { buildReconstruction, createReplaySteps, groupStageMoves } from './reconstruction.js';
import { applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';
import { SPEEDCUBEDB_CASES } from './speedcubedbCases.js';

test('records catalog rotations only when all matching variants agree', () => {
  const moves = [{ m: 'R', t: 10 }];
  const matches = matchRecordedAlgorithm(moves, 'x R');
  assert.ok(matches.length);
  assert.deepEqual(matches[0].map(group => group.label), ['x', 'R']);
  assert.deepEqual(consensusRotations(matches, 3, 2, 1).map(group => [group.label, group.start, group.stageIndex]), [['x', 3, 2]]);
  assert.deepEqual(consensusRotations([...matches, [{ start: 0, end: 1, label: 'R' }]], 3, 2, 1), []);
});

test('finds an inferred y rotation in an actual OLL catalog match', () => {
  const raw = ['R', "U'", 'R2', "D'", 'L', "F'", "L'", 'D', 'R2', 'U', "R'"];
  const moves = raw.map((m, i) => ({ m, t: i * 100 }));
  const groups = catalogInterpretations(moves, [{ kind:'oll', caseId:1, start:0, end:moves.length }]);
  assert.deepEqual(groups.rotations.map(rotation => [rotation.label, rotation.start, rotation.stageIndex]), [['y',0,0]]);
});

test('matches a wide turn and following moves in their catalog frame', () => {
  const moves = ['L', 'F', "L'", "U'"].map((m, i) => ({ m, t: i * 100 }));
  const matches = matchRecordedAlgorithm(moves, "r U r' U'");
  assert.ok(matches.length);
  assert.deepEqual(matches[0].map(group => group.label), ['r', 'U', "r'", "U'"]);
  assert.deepEqual(matches[0].map(group => group.inferred), [true, true, true, false]);
  assert.equal(matchRecordedAlgorithm(moves, "r U r' D").length, 0);
});

test('matches M/E/S pairs only with reliable 1 ms timestamps', () => {
  for (const [algorithm, first, second] of [['M', "R'", 'L'], ["E'", "U'", 'D'], ['S', 'F', "B'"]]) {
    const moves = [{ m: first, t: 10 }, { m: second, t: 11 }];
    assert.ok(matchRecordedAlgorithm(moves, algorithm).length, algorithm);
    assert.equal(matchRecordedAlgorithm([{ ...moves[0] }, { ...moves[1], t: 12 }], algorithm).length, 0);
    assert.equal(matchRecordedAlgorithm(moves, algorithm, { allowTimedSlices: false }).length, 0);
    assert.equal(matchRecordedAlgorithm([moves[0], { ...moves[1], approximate: true }], algorithm).length, 0);
  }
});

test('uses the actual PLL H catalog and preserves recorded move positions and states', () => {
  const moves = ['R2','L2','D','R2','L2','U2','R2','L2','D','R2','L2'].map((m,i) => ({ m, t: Math.floor(i / 3) * 100 + i % 3 }));
  const stages = [{ kind: 'pll', caseId: 'H', start: 0, end: moves.length }];
  const catalogGroups = catalogInterpretations(moves, stages);
  assert.equal(catalogGroups.get(0)?.label, 'M2');
  assert.equal(catalogGroups.get(2)?.label, 'U');
  const steps = createReplaySteps(moves, stages, { catalogGroups });
  assert.deepEqual(steps.flatMap(step => Array.from({ length: step.end - step.start }, (_, i) => step.start + i)), moves.map((_, i) => i));
  let state = SOLVED_FACELETS;
  for (const move of moves) state = applyFaceletMove(state, move.m);
  let replayed = SOLVED_FACELETS;
  for (const step of steps) for (const move of step.physicalMoves || moves.slice(step.start, step.end).map(item => item.m)) replayed = applyFaceletMove(replayed, move);
  assert.equal(replayed, state);
  assert.equal(catalogInterpretations(moves, [{ ...stages[0], caseId: 'unknown' }]).size, 0);
});

test('a catalog match can prevent the timing-only heuristic from overriding it', () => {
  const moves = [{ m: "R'", t: 10 }, { m: 'L', t: 11 }];
  assert.equal(groupStageMoves(moves, 0, 2, { inferSlices: true })[0].label, 'M');
  const catalogGroups = new Map([[0, { blocked: true }], [1, { blocked: true }]]);
  assert.deepEqual(groupStageMoves(moves, 0, 2, { inferSlices: true, catalogGroups }).map(group => group.label), ["R'", 'L']);
});

test('a complete recorded H permutation is identified in a real reconstruction', () => {
  const raw = ['R2','L2','D','R2','L2','U2','R2','L2','D','R2','L2'];
  const moves = raw.map((m, i) => ({ m, t: Math.floor(i / 3) * 100 + i % 3 }));
  const invert = move => move.endsWith('2') ? move : move.endsWith("'") ? move.slice(0, -1) : `${move}'`;
  const result = buildReconstruction({ scramble: raw.slice().reverse().map(invert).join(' '), moves });
  assert.equal(result.stages.find(stage => stage.kind === 'pll').caseId, 'H');
  const catalogGroups = catalogInterpretations(result.moves, result.stages);
  const labels = createReplaySteps(result.moves, result.stages, { catalogGroups }).map(step => step.label);
  assert.deepEqual(labels, ['M2', 'U', 'M2', 'U2', 'M2', 'U', 'M2']);
  assert.equal(result.states.length, moves.length + 1);
});

test('also checks the Advanced F2L catalog using the pair and slot position', () => {
  const item = SPEEDCUBEDB_CASES.find(entry => entry.id === 'scdb-1');
  const state = item.setup.split(' ').reduce(applyFaceletMove, SOLVED_FACELETS);
  const moves = item.algs[0].split(' ').map((m, i) => ({ m, t: i * 100 }));
  const stage = { kind: 'slot', caseId: 'other', start: 0, end: moves.length, colors: [state[13], state[22]] };
  const groups = catalogInterpretations(moves, [stage], { states: [state] });
  assert.ok(groups.has(0));
  assert.equal(catalogInterpretations(moves, [{ ...stage, colors: null }], { states: [state] }).size, 0);
});
