import test from 'node:test';
import assert from 'node:assert/strict';
import { matchCaseAlgorithm, matchRecordedAlgorithm, catalogInterpretations, consensusRotations } from './reconstructionCatalog.js';
import { buildReconstruction, createReplaySteps, groupStageMoves } from './reconstruction.js';
import { applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';
import { OLL_CASES, PLL_CASES } from './algorithms.js';
import { RECOMMENDED_ALGORITHMS } from './recommendedAlgorithms.js';
import { VERIFY_ENGINE } from './diagrams.js';
import { SPEEDCUBEDB_CASES } from './speedcubedbCases.js';
import { buildEditedTimeline } from './reconstructionEdits.js';
import { preferenceKey } from './algorithmPreferences.js';
import { libraryCases } from './libraryCases.js';
import { remapMoveByRotations, rotateReconstructionState } from './reconstructionOrientation.js';

test('In use selects the full variant and its replay frame in all four yaw orientations', () => {
  const cases = [
    ['OLL', 2, 0, "F R U R' U' B F' U L U' L' B'", "F R U R' U' S R U R' U' f'"],
    ['OLL', 2, 4, "F R U R' U' B F' U L U' L' B'", "f U R U' R' S' U R U' R' F'"],
    ['PLL', 'T', 0, "R U R' U' R' F R2 U' R' U' R U R' F'", "R U R' U' R' F R2 U' R' U' R U R' F'"],
  ];
  for (const [set,id,index,raw,expected] of cases) for (const yaw of [[],['y'],['y2'],["y'"]]) {
    const alg = libraryCases[set].find(item => item.id === id).algs[index];
    const preferences = { [preferenceKey(set,id,alg)]:{used:true} };
    const moves = ('U2 ' + raw).split(' ').map((m,i) => ({ m:remapMoveByRotations(m,yaw),t:i*120 }));
    const stages = [{kind:set.toLowerCase(),caseId:id,start:0,end:moves.length}];
    const groups = catalogInterpretations(moves, stages, { preferences });
    const {steps} = buildEditedTimeline({ moves, stages, states:[SOLVED_FACELETS] }, groups, {}, true);
    assert.equal(steps.filter(s => !s.rotation).map(s => s.label).join(' '), 'U2 ' + expected);
    const rotations = [];
    let state = SOLVED_FACELETS;
    for (const step of steps) {
      if (step.rotation) rotations.push(step.label);
      if (step.hiddenRotation) rotations.push(step.hiddenRotation);
      for (let i=step.start;i<step.end;i++) state = applyFaceletMove(state,moves[i].m);
      assert.equal(step.after, rotateReconstructionState(state, rotations));
      assert.deepEqual(step.physicalMoves,[step.label]);
    }
  }
});

test('full variants accept delayed wide turns in both orders, including doubles and primes', () => {
  for (const [face, middle, sign] of [['R','M',-1],['L','M',1],['U','E',-1],['D','E',1],['F','S',1],['B','S',-1]]) {
    for (const suffix of ['', "'", '2']) {
      const slice = middle + (sign === 1 || suffix === '2' ? suffix : suffix ? '' : "'");
      for (const pair of [[face+suffix,slice],[slice,face+suffix]]) {
        const moves = ['B',...pair,'L'].map((m,i) => ({m,t:i*160}));
        const alg = 'B ' + face + 'w' + suffix + ' L';
        assert.ok(matchCaseAlgorithm(moves,alg).length,alg);
        assert.equal(matchCaseAlgorithm(moves,alg.slice(0,-1)+'D').length,0);
      }
    }
  }
});

test('OLL 2 agrees on delayed S across different catalog orientations and retains the replay frame', () => {
  const raw = "U2 F R U R' U' B F' U L U' L' B'".split(' ');
  for (const gap of [6, 100, 350]) {
    const moves = raw.map((m, i) => ({ m, t: i * gap, simultaneousWithNext: false }));
    const stages = [{ kind:'oll', caseId:2, start:0, end:moves.length }];
    const catalog = catalogInterpretations(moves, stages);
    const { steps } = buildEditedTimeline({ moves, stages, states:[SOLVED_FACELETS] }, catalog, {}, true);
    assert.deepEqual(steps.map(step => step.label), "U2 F R U R' U' S R U R' U' B'".split(' '));
    assert.deepEqual(steps[6].physicalMoves, ['S']);
    assert.equal(steps[6].hiddenRotation, 'z');
    assert.equal(steps.at(-1).after, rotateReconstructionState(raw.reduce(applyFaceletMove, SOLVED_FACELETS), ['z']));
    assert.deepEqual(moves.map(move => move.m), raw);
    const wrong = [...moves, { m:'R', t:gap * moves.length }];
    const failed = catalogInterpretations(wrong, [{ ...stages[0], end:wrong.length }]);
    assert.equal(failed.size, 0);
    assert.equal(catalogInterpretations(moves, [{ ...stages[0], kind:'slot' }]).size, 0);
  }
});

test('delayed M/E/S require matching surrounding moves and reliable timestamps', () => {
  for (const [alg, seq] of [['E D',"U D' D"],['M R',"R L' R"],['S F',"B F' F"]]) {
    const moves = seq.split(' ').map((m,i) => ({m,t:i*100}));
    assert.ok(matchCaseAlgorithm(moves, alg).length);
    assert.equal(matchCaseAlgorithm(moves, alg, {allowTimedSlices:false}).length, 0);
    assert.equal(matchCaseAlgorithm(moves.map(move => ({...move, approximate:true})), alg).length, 0);
    assert.equal(matchCaseAlgorithm(moves.slice(0,2), alg[0]).length, 0);
    assert.equal(matchRecordedAlgorithm(moves, alg).length, 0);
  }
});

test('PLL H recognizes delayed double slices without altering the recorded turns', () => {
  const moves = 'R2 L2 D R2 L2 U2 R2 L2 D R2 L2'.split(' ').map((m,i) => ({m,t:i*125}));
  const stages = [{kind:'pll',caseId:'H',start:0,end:moves.length}];
  const catalog = catalogInterpretations(moves, stages);
  const {steps} = buildEditedTimeline({moves, stages, states:[SOLVED_FACELETS]}, catalog, {}, true);
  assert.deepEqual(steps.map(step => step.label), 'M2 U M2 U2 M2 U M2'.split(' '));
  assert.equal(steps.at(-1).after, moves.map(move => move.m).reduce(applyFaceletMove, SOLVED_FACELETS));
});

test('records catalog rotations only when all matching variants agree', () => {
  const moves = [{ m: 'R', t: 10 }];
  const matches = matchRecordedAlgorithm(moves, 'x R');
  assert.ok(matches.length);
  assert.deepEqual(matches[0].map(group => group.label), ['x', 'R']);
  assert.deepEqual(consensusRotations(matches, 3, 2, 1).map(group => [group.label, group.start, group.stageIndex]), [['x', 3, 2]]);
  assert.deepEqual(consensusRotations([...matches, [{ start: 0, end: 1, label: 'R' }]], 3, 2, 1), []);
});

test('matches OLL and PLL alternatives even when they are not in the recommended list', () => {
  for (const [kind, id, catalog] of [['oll', 2, OLL_CASES], ['pll', 'F', PLL_CASES]]) {
    const item = catalog.find(entry => entry.id === id);
    const recommended = new Set((RECOMMENDED_ALGORITHMS[kind.toUpperCase()][id] || []).map(entry => entry.alg));
    const algorithm = item.algs.find(alg => !recommended.has(alg) && VERIFY_ENGINE.parseAlg(alg)?.every(token => !'xyz'.includes(token.sym)));
    assert.ok(algorithm);
    const moves = VERIFY_ENGINE.parseAlg(algorithm).map(({sym, q}, index) => ({ m: sym + (q === 2 ? '2' : q === 3 ? "'" : ''), t: index * 100 }));
    const groups = catalogInterpretations(moves, [{ kind, caseId:id, start:0, end:moves.length }]);
    assert.equal(groups.matchedStages.has(0), true, `${kind} ${id}`);
  }
});

test('matches catalog inverse turns represented by three repeated quarter turns', () => {
  const moves = [{m:'R',t:0},{m:'R',t:100},{m:'R',t:200},{m:'U',t:300}];
  const matches = matchRecordedAlgorithm(moves, "R' U");
  assert.ok(matches.some(match => match[0].start === 0 && match[0].end === 3));
  assert.equal(matchRecordedAlgorithm(moves, 'R U').length, 0);
});

test('finds an inferred y rotation in an actual OLL catalog match', () => {
  const raw = ['R', "U'", 'R2', "D'", 'L', "F'", "L'", 'D', 'R2', 'U', "R'"];
  const moves = raw.map((m, i) => ({ m, t: i * 100 }));
  const groups = catalogInterpretations(moves, [{ kind:'oll', caseId:1, start:0, end:moves.length }]);
  assert.deepEqual(groups.rotations.map(rotation => [rotation.label, rotation.start, rotation.stageIndex]), [['y',0,0]]);
});

test('displays the agreed catalog notation while preserving recorded cube states', () => {
  const raw = ['R', "U'", 'R2', "D'", 'L', "F'", "L'", 'D', 'R2', 'U', "R'"];
  const invert = move => move.endsWith('2') ? move : move.endsWith("'") ? move.slice(0, -1) : `${move}'`;
  const moves = raw.map((m, i) => ({ m, t: i * 100 }));
  const result = buildReconstruction({ scramble: raw.slice().reverse().map(invert).join(' '), moves });
  const catalogGroups = catalogInterpretations(result.moves, result.stages, { states: result.states });
  const timeline = buildEditedTimeline(result, catalogGroups, {}, true);
  assert.equal(timeline.steps.map(step => step.label).join(' '), "y R U' R2 D' r U' r' D R2 U R'");
  assert.equal(timeline.steps.at(-1).after, rotateReconstructionState(result.states.at(-1), ['y']));
  assert.deepEqual(moves.map(move => move.m), raw);
});

test('matches a wide turn and following moves in their catalog frame', () => {
  const moves = ['L', 'F', "L'", "U'"].map((m, i) => ({ m, t: i * 100 }));
  const matches = matchRecordedAlgorithm(moves, "r U r' U'");
  assert.ok(matches.length);
  assert.deepEqual(matches[0].map(group => group.label), ['r', 'U', "r'", "U'"]);
  assert.deepEqual(matches[0].map(group => group.inferred), [true, true, true, false]);
  assert.equal(matchRecordedAlgorithm(moves, "r U r' D").length, 0);
});

test('matches all wide turns as near-simultaneous face and slice events', () => {
  const combinations = [
    ['Rw', 'R', "M'"], ['Lw', 'L', 'M'], ['Uw', 'U', "E'"],
    ['Dw', 'D', 'E'], ['Fw', 'F', 'S'], ['Bw', 'B', "S'"],
  ];
  const invert = move => move.endsWith("'") ? move.slice(0, -1) : `${move}'`;
  for (const [wide, outer, middle] of combinations) {
    for (const [algorithm, first, second] of [[wide, outer, middle], [`${wide}'`, invert(outer), invert(middle)], [`${wide}2`, `${outer[0]}2`, `${middle[0]}2`]]) {
      for (const pair of [[first, second], [second, first]]) {
        const events = pair.map((m, i) => ({ m, t: 100 + i * 5 }));
        const matches = matchRecordedAlgorithm(events, algorithm);
        assert.ok(matches.length, `${algorithm}: ${pair.join(' ')}`);
        assert.equal(matches[0][0].end, 2);
        assert.equal(matches[0][0].inferred, true);
        assert.equal(matchRecordedAlgorithm([events[0], { ...events[1], t:106 }], algorithm).length, 0);
        assert.equal(matchRecordedAlgorithm([events[0], { ...events[1], approximate:true }], algorithm).length, 0);
        assert.equal(matchRecordedAlgorithm(events, algorithm, { allowTimedSlices:false }).length, 0);
      }
    }
  }
});

test('matches a wide turn from the opposite face only in the context of a compatible algorithm', () => {
  const events = [{ m:'L', t:0 }];
  const matches = matchRecordedAlgorithm(events, 'Rw');
  assert.ok(matches.some(match => match[0].label === 'r' && match[0].inferred));
  assert.equal(matchRecordedAlgorithm(events, 'U').length, 0);
});

test('recognizes a wide catalog turn encoded as face plus slice and retains the raw sequence', () => {
  const raw = ['R', "U'", 'R2', "D'", 'R', "M'", "U'", "R'", 'M', 'D', 'R2', 'U', "R'"];
  const moves = raw.map((m, i) => ({ m, t: i === 5 || i === 8 ? (i - 1) * 100 + 1 : i * 100 }));
  const groups = catalogInterpretations(moves, [{ kind:'oll', caseId:1, start:0, end:moves.length }]);
  assert.equal(groups.matchedStages.has(0), true);
  assert.equal(groups.get(4)?.label, 'r');
  assert.deepEqual(groups.get(4)?.physicalMoves, ['R', "M'"]);
  assert.equal(groups.get(7)?.label, "r'");
  assert.deepEqual(groups.get(7)?.physicalMoves, ["R'", 'M']);
  assert.deepEqual(moves.map(move => move.m), raw);
});

test('wide turn replay preserves both recorded physical turns and the final cube state', () => {
  const raw = ['R', "U'", 'R2', "D'", 'R', "M'", "U'", "R'", 'M', 'D', 'R2', 'U', "R'"];
  const moves = raw.map((m, i) => ({ m, t: i === 5 || i === 8 ? (i - 1) * 100 + 1 : i * 100 }));
  const states = moves.reduce((all, move) => [...all, applyFaceletMove(all.at(-1), move.m)], [SOLVED_FACELETS]);
  const stages = [{ kind:'oll', caseId:1, start:0, end:moves.length }];
  const catalogGroups = catalogInterpretations(moves, stages);
  const timeline = buildEditedTimeline({ moves, states, stages }, catalogGroups, {}, true);
  const wide = timeline.steps.find(step => step.label === 'r');
  assert.ok(wide);
  assert.equal(wide.physicalMoves.length, 2);
  assert.equal(wide.after, wide.physicalMoves.reduce(applyFaceletMove, wide.before));
  const inferredRotations = timeline.steps.filter(step => step.rotation).map(step => step.label);
  assert.equal(timeline.steps.at(-1).after, rotateReconstructionState(states.at(-1), inferredRotations));
  assert.deepEqual(moves.map(move => move.m), raw);
});

test('matches M/E/S pairs only with reliable timestamps within five milliseconds', () => {
  for (const [algorithm, first, second] of [['M', "R'", 'L'], ["E'", "U'", 'D'], ['S', 'F', "B'"]]) {
    const moves = [{ m: first, t: 10 }, { m: second, t: 11 }];
    assert.ok(matchRecordedAlgorithm(moves, algorithm).length, algorithm);
    assert.ok(matchRecordedAlgorithm([moves[0], { ...moves[1], t: 15 }], algorithm).length);
    assert.equal(matchRecordedAlgorithm([moves[0], { ...moves[1], t: 16 }], algorithm).length, 0);
    assert.equal(matchRecordedAlgorithm(moves, algorithm, { allowTimedSlices: false }).length, 0);
    assert.equal(matchRecordedAlgorithm([moves[0], { ...moves[1], approximate: true }], algorithm).length, 0);
  }
});

test('ignores boundary U moves while preserving internal U and original indexes', () => {
  const moves = ['U2','R','U',"R'","U'"].map((m, i) => ({ m, t: i * 100 }));
  const matches = matchRecordedAlgorithm(moves, "U R U R' U2", { ignoreBoundaryU: true });
  assert.ok(matches.length);
  assert.deepEqual(matches[0].map(group => [group.label, group.start, group.end]), [['R',1,2],['U',2,3],["R'",3,4]]);
  assert.equal(matchRecordedAlgorithm(['R',"U'","R'"].map((m, i) => ({ m, t: i * 100 })), "R U R'", { ignoreBoundaryU:true }).length, 0);
  assert.equal(matchRecordedAlgorithm([{m:'U',t:0}], 'U', {ignoreBoundaryU:true}).length, 0);
});

test('does not discard a boundary U that is part of an E turn', () => {
  const moves = [{ m:"U'", t:100 }, { m:'D', t:101 }];
  const matches = matchRecordedAlgorithm(moves, "E'", { ignoreBoundaryU:true });
  assert.ok(matches.some(match => match[0].start === 0 && match[0].end === 2));
  const reverse = [{ m:'D', t:100 }, { m:"U'", t:101 }];
  assert.ok(matchRecordedAlgorithm(reverse, "E'", { ignoreBoundaryU:true }).some(match => match[0].start === 0 && match[0].end === 2));
});

test('finds a PLL H algorithm with extra U turns without dropping them from replay', () => {
  const core = ['R2','L2','D','R2','L2','U2','R2','L2','D','R2','L2'];
  const raw = ['U', ...core, "U'"];
  const moves = raw.map((m, i) => ({ m, t: i === 1 || i === 4 || i === 7 || i === 10 ? i * 100 : i === 2 || i === 5 || i === 8 || i === 11 ? (i - 1) * 100 + 1 : i * 100 }));
  const stages = [{ kind:'pll', caseId:'H', start:0, end:moves.length }];
  const catalogGroups = catalogInterpretations(moves, stages);
  assert.equal(catalogGroups.matchedStages.has(0), true);
  const steps = createReplaySteps(moves, stages, { catalogGroups });
  assert.equal(steps[0].label, 'U');
  assert.equal(steps.at(-1).label, "U'");
  assert.ok(steps.some(step => step.label === 'M2' && step.inferred));
  assert.deepEqual(steps.flatMap(step => Array.from({ length: step.end - step.start }, (_, i) => step.start + i)), moves.map((_, i) => i));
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
  const unknown = catalogInterpretations(moves, [{ ...stages[0], caseId: 'unknown' }]);
  assert.equal(unknown.size, 0);
  assert.equal(unknown.matchedStages.size, 0);
});

test('a reliable opposite-face pair is grouped even when a catalog match blocks its fallback', () => {
  const moves = [{ m: "R'", t: 10 }, { m: 'L', t: 11 }];
  assert.equal(groupStageMoves(moves, 0, 2, { inferSlices: true })[0].label, "M'");
  const catalogGroups = new Map([[0, { blocked: true }], [1, { blocked: true }]]);
  assert.deepEqual(groupStageMoves(moves, 0, 2, { inferSlices: true, catalogGroups }).map(group => group.label), ["M'"]);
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

test('a catalog-matched solve remains consistent after hidden slice rotations', () => {
  const raw = ['R2','L2','D','R2','L2','U2','R2','L2','D','R2','L2'];
  const moves = raw.map((m, i) => ({ m, t: Math.floor(i / 3) * 100 + i % 3 }));
  const invert = move => move.endsWith('2') ? move : move.endsWith("'") ? move.slice(0, -1) : `${move}'`;
  const result = buildReconstruction({ scramble: raw.slice().reverse().map(invert).join(' '), moves });
  const catalog = catalogInterpretations(result.moves, result.stages, { states: result.states });
  const timeline = buildEditedTimeline(result, catalog, {}, true);
  let state = result.states[0];
  const rotations = [];
  for (const step of timeline.steps) {
    if (step.rotation) rotations.push(step.label);
    else {
      for (let index = step.start; index < step.end; index++) state = applyFaceletMove(state, result.moves[index].m);
      if (step.hiddenRotation) rotations.push(step.hiddenRotation);
    }
    assert.equal(step.after, rotateReconstructionState(state, rotations), `${step.label} at ${step.start}`);
  }
  assert.ok(timeline.solved);
  assert.ok(timeline.steps.some(step => step.hiddenRotation));
  assert.deepEqual(moves.map(move => move.m), raw);
});

test('does not match Advanced F2L algorithms in reconstruction', () => {
  const item = SPEEDCUBEDB_CASES.find(entry => entry.id === 'scdb-1');
  const state = item.setup.split(' ').reduce(applyFaceletMove, SOLVED_FACELETS);
  const moves = item.algs[0].split(' ').map((m, i) => ({ m, t: i * 100 }));
  const stage = { kind: 'slot', caseId: 'other', start: 0, end: moves.length, colors: [state[13], state[22]] };
  const groups = catalogInterpretations(moves, [stage], { states: [state] });
  assert.equal(groups.size, 0);
  assert.equal(catalogInterpretations(moves, [{ ...stage, colors: null }], { states: [state] }).size, 0);
});
test('cancelling outer and wide turns match a slice in either notation and order', () => {
  for (const [face, slice] of [['F','S'],['B',"S'"],['L','M'],['R',"M'"],['D','E'],['U',"E'"]]) {
    for (const [outer, wide, expected] of [
      [face + "'", face + 'w', slice],
      [face, face.toLowerCase() + "'", slice.length === 2 ? slice[0] : slice + "'"],
      [face + '2', face + 'w2', slice[0] + '2'],
    ]) {
      for (const pair of [[outer,wide],[wide,outer]]) {
        const events = pair.map((m,i) => ({m,t:i*100}));
        assert.ok(matchRecordedAlgorithm(events, expected).length);
        assert.ok(matchRecordedAlgorithm([{m:expected}], pair.join(' ')).length);
      }
    }
  }
});
