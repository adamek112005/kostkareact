import test from 'node:test';
import assert from 'node:assert/strict';
import { inferSlicePair } from './sliceInference.js';
import { buildReconstruction, groupStageMoves } from './reconstruction.js';
import { createScrambleTracker, advanceScrambleTracker, describeScramble } from './scramble.js';
import { applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';
import { buildEditedTimeline } from './reconstructionEdits.js';
import { rotateReconstructionState } from './reconstructionOrientation.js';

test('recognizes opposite-face pairs within five milliseconds conservatively', () => {
  for (const [a, b, result] of [['R',"L'",'M'], ["R'",'L',"M'"], ['U',"D'",'E'], ["U'",'D',"E'"], ["F'",'B','S'], ['F',"B'","S'"], ['R2','L2','M2']]) {
    const first = { m:a, t:100 }, second = { m:b, t:101 };
    assert.equal(inferSlicePair(first, second), result);
    assert.equal(inferSlicePair({ ...second, t:100 }, { ...first, t:101 }), result);
    assert.equal(inferSlicePair(first, { ...second, t:100 }), result);
    assert.equal(inferSlicePair(first, { ...second, t:105 }), result);
    assert.equal(inferSlicePair(first, { ...second, t:106 }), null);
    assert.equal(inferSlicePair(first, { ...second, t:99 }), null);
    assert.equal(inferSlicePair(first, { ...second, approximate:true }), null);
  }
  assert.equal(inferSlicePair({m:'R',t:1}, {m:'L',t:2}), null);
  assert.equal(inferSlicePair({m:'L'}, {m:"R'"}), null);
});

test('uses recorded clocks to identify simultaneous reports after cube-clock calibration', () => {
  const first = { m:"F'", t:100, localTimestamp:2000, cubeTimestamp:5000 };
  const second = { m:'B', t:113, localTimestamp:2000, cubeTimestamp:5013 };
  assert.equal(inferSlicePair(first, second), 'S');
  assert.equal(inferSlicePair(first, { ...second, cubeTimestamp:5026 }), null);
  assert.equal(inferSlicePair(first, { ...second, localTimestamp:2006 }), null);
  assert.equal(inferSlicePair(first, { ...second, approximate:true }), null);
  assert.equal(inferSlicePair(first, { ...second, cubeTimestamp:5003, localTimestamp:2050 }), 'S');
  assert.equal(inferSlicePair(first, { ...second, cubeTimestamp:5003, localTimestamp:2101 }), null);
  assert.equal(inferSlicePair({ ...first, t:null }, { ...second, t:null }), 'S');
  assert.equal(inferSlicePair({ m:"F'", t:null }, { m:'B', t:null }), null);
});

test('clock metadata survives a complete reconstruction and can identify the reported slice', () => {
  const solve = { scramble:"B' F", moves:[
    { m:"F'", t:100, localTimestamp:2000, cubeTimestamp:5000 },
    { m:'B', t:113, localTimestamp:2000, cubeTimestamp:5013 },
  ] };
  const data = buildReconstruction(solve);
  assert.equal(data.moves[0].localTimestamp, 2000);
  assert.equal(data.moves[1].cubeTimestamp, 5013);
  const timeline = buildEditedTimeline(data, new Map(), {}, true);
  assert.equal(timeline.steps.length, 1);
  assert.ok(timeline.steps[0].hiddenRotation);
  assert.ok(timeline.solved);
});

test('consecutive inferred slices and grouped double face reports render as one M2, E2 or S2', () => {
  for (const [first, second, slice, rotation] of [['R', "L'", 'M2', 'x2'], ['U', "D'", 'E2', 'y2'], ["F'", 'B', 'S2', 'z2']]) {
    for (const sequence of [[first, second, first, second], [first, first, second, second]]) {
      const moves = sequence.map((m, index) => ({ m, t: sequence[1] === second ? [0, 1, 100, 101][index] : index }));
      const stages = [{ kind:'pll', start:0, end:4 }];
      const timeline = buildEditedTimeline({ moves, states:[SOLVED_FACELETS], stages }, new Map(), {}, true);
      assert.equal(timeline.steps.length, 1, sequence.join(' '));
      assert.equal(timeline.steps[0].label, slice);
      const raw = moves.reduce((state, move) => applyFaceletMove(state, move.m), SOLVED_FACELETS);
      assert.equal(timeline.steps[0].after, rotateReconstructionState(raw, [rotation]));
    }
  }
});

test('a wide move and its inverse leave scramble tracking consistent', () => {
  for (const move of 'urfdlb') {
    let tracker = createScrambleTracker('R U');
    let state = applyFaceletMove(SOLVED_FACELETS, move);
    tracker = advanceScrambleTracker(tracker, move, state);
    assert.equal(describeScramble(tracker).wrong, true);
    state = applyFaceletMove(state, `${move}'`);
    tracker = advanceScrambleTracker(tracker, `${move}'`, state);
    assert.equal(state, SOLVED_FACELETS);
    assert.equal(describeScramble(tracker).wrong, false);
  }
});

test('inferred pairs do not cross stage boundaries or alter original moves', () => {
  const moves = [{m:"R'",t:5},{m:'L',t:6}];
  assert.equal(groupStageMoves(moves, 0, 1, {inferSlices:true})[0].label, "R'");
  const grouped = groupStageMoves(moves, 0, 2, {inferSlices:true});
  assert.equal(grouped[0].label, "M'");
  assert.deepEqual(grouped[0].physicalMoves, ["R'",'L']);
  assert.deepEqual(moves.map(move => move.m), ["R'",'L']);
});

test('each inferred slice applies its associated hidden rotation without adding a replay step', () => {
  const cases = [
    ['R', "L'", 'M', "x'"], ["R'", 'L', "M'", 'x'],
    ['U', "D'", 'E', "y'"], ["U'", 'D', "E'", 'y'],
    ["F'", 'B', 'S', 'z'], ['F', "B'", "S'", "z'"],
    ['R2', 'L2', 'M2', 'x2'], ['U2', 'D2', 'E2', 'y2'], ['F2', 'B2', 'S2', 'z2'],
  ];
  const reference = Array.from({ length: 54 }, (_, index) => String.fromCharCode(0x100 + index)).join('');
  for (const [first, second, slice, rotation] of cases) for (const pair of [[first, second], [second, first]]) {
    const moves = [...pair, 'F', 'U'].map((m, index) => ({ m, t: index < 2 ? index : index * 100 }));
    const stages = [{ kind: 'pll', start: 0, end: moves.length }];
    const timeline = buildEditedTimeline({ moves, states: [reference], stages }, new Map(), {}, true);
    assert.equal(timeline.steps.length, 3, pair.join(' '));
    assert.equal(timeline.steps[0].label, slice);
    assert.equal(timeline.steps[0].hiddenRotation, rotation);
    assert.deepEqual(timeline.steps[0].physicalMoves, [slice]);
    let raw = reference;
    for (const step of timeline.steps) {
      for (let index = step.start; index < step.end; index++) raw = applyFaceletMove(raw, moves[index].m);
      assert.equal(step.after, rotateReconstructionState(raw, [rotation]), `${pair.join(' ')} at ${step.end}`);
    }
    assert.deepEqual(moves.map(move => move.m), [...pair, 'F', 'U']);
  }
});

test('successive inferred slices preserve their evolving reference frame', () => {
  const reference = Array.from({ length: 54 }, (_, index) => String.fromCharCode(0x100 + index)).join('');
  const moves = [{ m:'R',t:1 }, { m:"L'",t:2 }, { m:'U',t:200 }, { m:"D'",t:201 }, { m:'F',t:400 }];
  const stages = [{ kind: 'cross', start: 0, end: moves.length }];
  const timeline = buildEditedTimeline({ moves, states: [reference], stages }, new Map(), {}, true);
  assert.equal(timeline.steps.length, 3);
  let raw = reference;
  const rotations = [];
  for (const step of timeline.steps) {
    for (let index = step.start; index < step.end; index++) raw = applyFaceletMove(raw, moves[index].m);
    if (step.hiddenRotation) rotations.push(step.hiddenRotation);
    assert.equal(step.after, rotateReconstructionState(raw, rotations));
  }
  assert.equal(rotations.length, 2);
});

test('a fast pair crossing a stage boundary is one step, without changing the saved stage data', () => {
  const moves = [{ m:'R',t:100 }, { m:"L'",t:101 }, { m:'U',t:300 }];
  const stages = [{ kind:'cross', start:0, end:1 }, { kind:'oll', start:1, end:3 }];
  const timeline = buildEditedTimeline({ moves, states:[SOLVED_FACELETS], stages }, new Map(), {}, true);
  assert.equal(timeline.steps.length, 2);
  assert.equal(timeline.steps[0].label, 'M');
  assert.equal(timeline.steps[0].stageIndex, 0);
  assert.deepEqual(timeline.steps.map(step => [step.start, step.end]), [[0, 2], [2, 3]]);
  const raw = moves.reduce((state, move) => applyFaceletMove(state, move.m), SOLVED_FACELETS);
  assert.equal(timeline.steps.at(-1).after, rotateReconstructionState(raw, ["x'"]));
  assert.deepEqual(stages.map(stage => [stage.start, stage.end]), [[0, 1], [1, 3]]);
  const edited = buildEditedTimeline({ moves, states:[SOLVED_FACELETS], stages }, new Map(), { '1:oll': "L' U" }, true);
  assert.equal(edited.steps[0].label, 'R');
  const withF2l = [{ kind:'cross', start:0, end:1 }, { kind:'slot', start:1, end:3 }];
  const f2lTimeline = buildEditedTimeline({ moves, states:[SOLVED_FACELETS], stages:withF2l }, new Map(), {}, true);
  assert.deepEqual(f2lTimeline.steps.map(step => step.label), ['R', "L'", 'U']);
});
