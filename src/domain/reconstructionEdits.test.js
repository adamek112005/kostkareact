import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCubeRotation, applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';
import { parseEditedMoves, buildEditedTimeline, reconstructionSource } from './reconstructionEdits.js';

const moves = [{ m:'R', t:0 }, { m:'U', t:500 }];
const original = moves.reduce((states, move) => [...states, applyFaceletMove(states.at(-1), move.m)], [SOLVED_FACELETS]);
const data = { moves, states: original, stages: [{ kind:'cross', start:0, end:1 }, { kind:'slot', start:1, end:2 }] };

test('accepts standard, wide, middle and rotation notation and rejects invalid moves', () => {
  assert.deepEqual(parseEditedMoves("R Rw2 M3 U4 x y2 z3'"), ['R','r2','M3','U4','x','y2','z']);
  assert.deepEqual(parseEditedMoves('   '), []);
  assert.throws(() => parseEditedMoves('R Q'), /Unsupported move: Q/);
});

test('the original replay keeps every recorded cube state', () => {
  const timeline = buildEditedTimeline(data, new Map(), {}, false);
  assert.deepEqual(timeline.steps.map(step => step.after), original.slice(1));
  assert.deepEqual(moves.map(move => move.m), ['R','U']);
});

test('inferred rotations animate as separate steps without losing recorded moves', () => {
  const catalog = new Map();
  catalog.rotations = [{ stageIndex:0, start:0, end:0, label:'x', inferred:true, rotation:true, source:'catalog' }];
  const timeline = buildEditedTimeline(data, catalog, {}, false);
  assert.deepEqual(timeline.steps.map(step => step.label), ['x','R','B']);
  assert.equal(timeline.steps[2].source, 'orientation');
  assert.equal(timeline.steps[0].after, applyCubeRotation(original[0], 'x'));
  assert.equal(timeline.steps.at(-1).after, applyCubeRotation(original.at(-1), 'x'));
  assert.equal(timeline.steps[0].inferred, true);
});

test('edits replace only their stage and preserve original recording and stage boundaries', () => {
  const solve = { scramble:'U', moves };
  const fingerprint = reconstructionSource(solve);
  const timeline = buildEditedTimeline(data, new Map(), { '0:cross':'F x U' }, false);
  assert.deepEqual(timeline.steps.map(step => step.label), ['F','x','U','B']);
  assert.ok(timeline.steps.slice(0, 3).every(step => step.edited && step.approximate));
  let state = applyFaceletMove(SOLVED_FACELETS, 'F');
  state = applyCubeRotation(state, 'x');
  state = applyFaceletMove(state, 'U');
  assert.equal(timeline.steps[2].after, state);
  state = applyFaceletMove(state, timeline.steps[3].physicalMoves[0]);
  assert.equal(timeline.steps[3].after, state);
  assert.equal(reconstructionSource(solve), fingerprint);
  assert.equal(buildEditedTimeline(data, new Map(), { '0:cross':'' }, false).steps.length, 1);
});

test('source identity is stable across JSON object key order and changes when moves change', () => {
  const a = { scramble:'R', moves:[{ m:"R'", t:200, approximate:false }] };
  const reordered = { scramble:'R', moves:[{ approximate:false, t:200, m:"R'" }] };
  assert.equal(reconstructionSource(a), reconstructionSource(reordered));
  assert.notEqual(reconstructionSource(a), reconstructionSource({ ...a, moves:[{ m:"R'", t:201 }] }));
});

test('edited triple and quadruple turns retain their notation and resulting position', () => {
  const timeline = buildEditedTimeline(data, new Map(), { '0:cross': "U3 R4 M3' x4" }, false);
  assert.deepEqual(timeline.steps.slice(0, 4).map(step => step.label), ['U3', 'R4', "M3'", 'x4']);
  let state = SOLVED_FACELETS;
  for (const move of ['U3', 'R4', "M3'"]) state = applyFaceletMove(state, move);
  assert.equal(timeline.steps[3].after, state);
});

test('omits recorded F2L middle moves without changing saved moves', () => {
  const originalMoves = ['R', 'M', 'U', 'E2', 'F', "S'", 'L'].map((m, index) => ({m, t:index * 100}));
  const stages = [{kind:'slot', start:0, end:originalMoves.length}];
  const f2l = { moves:originalMoves, states:[SOLVED_FACELETS], stages };
  const timeline = buildEditedTimeline(f2l, new Map(), {}, true);
  assert.deepEqual(timeline.steps.map(step => step.label), ['R', 'U', 'F', 'L']);
  assert.equal(timeline.omittedF2lMoves, 3);
  const expected = ['R','U','F','L'].reduce(applyFaceletMove, SOLVED_FACELETS);
  assert.equal(timeline.steps.at(-1).after, expected);
  assert.deepEqual(originalMoves.map(move => move.m), ['R','M','U','E2','F',"S'",'L']);
});

test('manual F2L middle moves and rotations appear as individual replay steps and change cube state', () => {
  const originalMoves = [{ m:'R', t:0 }, { m:"L'", t:1 }, { m:'U', t:300 }];
  const f2l = { moves: originalMoves, states: [SOLVED_FACELETS], stages: [{kind:'slot', start:0, end:3}] };
  const original = JSON.stringify(originalMoves);
  const recorded = buildEditedTimeline(f2l, new Map(), {}, true);
  assert.deepEqual(recorded.steps.map(step => step.label), ['R', "L'", 'U']);
  const labels = ['M', "E'", 'S2', 'x', 'y2', "z'", 'R'];
  const edited = buildEditedTimeline(f2l, new Map(), { '0:slot': labels.join(' ') }, true);
  assert.deepEqual(edited.steps.map(step => step.label), labels);
  let state = SOLVED_FACELETS;
  for (const [index, label] of labels.entries()) {
    state = /^[xyz]/.test(label) ? applyCubeRotation(state, label) : applyFaceletMove(state, label);
    assert.equal(edited.steps[index].after, state);
    assert.deepEqual(edited.steps[index].physicalMoves, [label]);
    assert.equal(Boolean(edited.steps[index].rotation), /^[xyz]/.test(label));
  }
  assert.equal(edited.omittedF2lMoves, 0);
  assert.equal(JSON.stringify(originalMoves), original);
});
