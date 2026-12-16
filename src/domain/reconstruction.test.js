import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReconstruction, createReplaySteps, groupStageMoves, reconstructionDisplayStages, reconstructionTimeLabel, replayInterval, replayStepInterval } from './reconstruction.js';
import { applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';
import { orientReconstruction, rotateReconstructionState } from './reconstructionOrientation.js';
import { buildEditedTimeline } from './reconstructionEdits.js';
import { animationQuarterTurns } from './cubeAnimation.js';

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
  assert.equal(result.moves.length, 1);
  assert.equal(result.hasTiming, false);
  assert.ok(result.warnings.some(warning => warning.includes('invalid move')));
  assert.equal(result.states.at(-1), rotateReconstructionState(SOLVED_FACELETS, result.orientation));
});
test('handles middle, double and inverse moves without losing states', () => {
  const result = buildReconstruction({ scramble: 'R2', moves: ['M', 'E2', "S'", 'S', 'E2', "M'", 'R2'] });
  assert.equal(result.states.length, 8);
  assert.equal(result.states.at(-1), rotateReconstructionState(SOLVED_FACELETS, result.orientation));
  for (let i = 0; i < result.moves.length; i++) assert.equal(result.states[i + 1], applyFaceletMove(result.states[i], result.moves[i].m));
});
test('manual or malformed data is safe', () => {
  assert.match(buildReconstruction({ scramble: 'R', moves: [] }).error, /unavailable/);
  assert.match(buildReconstruction({ scramble: 'R x', moves: ['R'] }).error, /unsupported/);
  assert.match(buildReconstruction({ moves: ['R'] }).error, /Scramble unavailable/);
});
test('presents four F2L pairs separately without changing move ranges or edit indexes', () => {
  const stages = [{ kind:'cross', start:0, end:2 }, ...[0,1,2,3].map(index => ({ kind:'slot', start:index + 2, end:index + 3 })), { kind:'oll', start:6, end:7 }, { kind:'pll', start:7, end:8 }];
  const displayed = reconstructionDisplayStages(stages);
  assert.deepEqual(displayed.map(stage => stage.label || stage.kind), ['cross', 'Pair 1', 'Pair 2', 'Pair 3', 'Pair 4', 'oll', 'pll']);
  assert.deepEqual(displayed.map(stage => stage.indices), [[0], [1], [2], [3], [4], [5], [6]]);
  assert.deepEqual(displayed.map(stage => [stage.start, stage.end]), stages.map(stage => [stage.start, stage.end]));
  assert.equal(stages.length, 7);
});
test('a skipped F2L pair keeps its own empty range and existing stage label', () => {
  const stages = [{ kind:'slot', label:'Pair 1', start:0, end:0 }, { kind:'slot', label:'Pair 2', start:0, end:2 }];
  const displayed = reconstructionDisplayStages(stages);
  assert.deepEqual(displayed.map(stage => [stage.label, stage.start, stage.end, stage.indices[0]]), [['Pair 1', 0, 0, 0], ['Pair 2', 0, 2, 1]]);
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
test('double turns are a single replay step with the correct resulting cube state', () => {
  const moves = [{ m: 'L', t: 0 }, { m: 'L', t: 120 }, { m: "R'", t: 250 }, { m: "R'", t: 400 }];
  const stages = [{ start: 0, end: 2 }, { start: 2, end: 4 }];
  const steps = createReplaySteps(moves, stages);
  assert.deepEqual(steps.map(step => step.label), ['L2', 'R2']);
  let actual = SOLVED_FACELETS;
  for (const move of moves) actual = applyFaceletMove(actual, move.m);
  let replayed = SOLVED_FACELETS;
  for (const step of steps) replayed = applyFaceletMove(replayed, step.label);
  assert.equal(replayed, actual);
  assert.equal(replayStepInterval(moves, steps, 0, 'original', 1), 120);
  assert.equal(replayStepInterval(moves, steps, 1, 'original', 1), 280);
  assert.equal(replayStepInterval(moves, steps, 1, 'even', 2), 200);
});
test('normalizes three-turn notation for scramble, moves, and slice turns', () => {
  for (const face of 'URFDLBMES') {
    assert.equal(applyFaceletMove(SOLVED_FACELETS, `${face}3`), applyFaceletMove(SOLVED_FACELETS, `${face}'`));
    assert.equal(applyFaceletMove(SOLVED_FACELETS, `${face}3'`), applyFaceletMove(SOLVED_FACELETS, face));
  }
  const result = buildReconstruction({ scramble: 'U3 R', moves: ["R3", "U3'"] });
  assert.deepEqual(result.moves.map(move => move.m), ["R'", 'U']);
  assert.equal(result.states.length, 3);
  assert.equal(result.states.at(-1), SOLVED_FACELETS);
});

test('groups and animates three or four repeated turns with correct states', () => {
  for (const [face, count] of [['U', 3], ['U', 4], ["R'", 3], ["M'", 4]]) {
    const moves = Array.from({ length: count }, (_, index) => ({ m: face, t: index * 100 }));
    const stages = [{ kind:'cross', start:0, end:count }];
    const timeline = buildEditedTimeline({ moves, states:[SOLVED_FACELETS], stages }, new Map(), {}, false);
    assert.equal(timeline.steps.length, 1);
    const step = timeline.steps[0];
    assert.equal(step.label, `${face[0]}${count}${face.endsWith("'") ? "'" : ''}`);
    assert.equal(step.after, moves.reduce((state, move) => applyFaceletMove(state, move.m), SOLVED_FACELETS));
    assert.equal(animationQuarterTurns(step.physicalMoves[0], step.physicalMoves), count * (face.endsWith("'") ? -1 : 1));
  }
});

test('imports explicit U3 and U4 and retains their full animation without changing the saved moves', () => {
  const moves = [{m:'U3',t:0},{m:'U4',t:100},{m:"R'",t:200}];
  const result = buildReconstruction({ scramble:'R', moves });
  assert.equal(result.states.length, 4);
  assert.equal(result.states[1], result.states[2]);
  const timeline = buildEditedTimeline(result, new Map(), {}, false);
  const first = timeline.steps.find(step => step.start === 0);
  const second = timeline.steps.find(step => step.start === 1);
  assert.match(first.label, /^[URFDLB]3'?$/);
  assert.match(second.label, /^[URFDLB]4'?$/);
  assert.equal(Math.abs(animationQuarterTurns(first.physicalMoves[0], first.physicalMoves)), 3);
  assert.equal(Math.abs(animationQuarterTurns(second.physicalMoves[0], second.physicalMoves)), 4);
  assert.deepEqual(moves.map(move => move.m), ['U3','U4',"R'"]);
});
test('shows current and total time, penalties, DNF and unavailable timing', () => {
  const moves = [{ t: 0 }, { t: 1200, approximate: true }, { t: null }];
  assert.equal(reconstructionTimeLabel({ time: 5 }, moves, 0), '0.00s / 5.00s');
  assert.equal(reconstructionTimeLabel({ time: 5, plus2: true }, moves, 2), '~1.20s / 7.00s (+2)');
  assert.equal(reconstructionTimeLabel({ time: 5, dnf: true }, moves, 3), '— / 5.00s (DNF)');
  assert.equal(reconstructionTimeLabel({}, moves, 1), '0.00s / —');
});

test('orients all cross colors on the bottom and preserves every face and slice turn', () => {
  const faces = { white: 'U', yellow: 'D', green: 'F', blue: 'B', red: 'R', orange: 'L' };
  const moves = [...'URFDLBMESurfdlb'].flatMap(face => ['', "'", '2'].map(suffix => ({ m: face + suffix, t: 123 })));
  const states = [SOLVED_FACELETS];
  for (const move of moves) states.push(applyFaceletMove(states.at(-1), move.m));
  for (const [color, face] of Object.entries(faces)) {
    const oriented = orientReconstruction(color, moves, states);
    assert.ok(oriented, color);
    assert.equal(oriented.states[0][31], face, color);
    for (let i = 0; i < moves.length; i++) {
      assert.equal(applyFaceletMove(oriented.states[i], oriented.moves[i].m), oriented.states[i + 1], `${color}: ${moves[i].m}`);
      assert.equal(oriented.moves[i].t, 123);
    }
  }
  assert.equal(orientReconstruction('unknown', moves, states), null);
});

test('keeps recognized cases attached to their corresponding analysis stages', () => {
  const result = buildReconstruction(sample);
  assert.equal(result.stages.find(stage => stage.kind === 'cross')?.chip, result.crossColor);
  assert.equal(result.stages.find(stage => stage.kind === 'oll')?.caseId, 'skip');
  assert.ok(result.stages.find(stage => stage.kind === 'pll'));
});
