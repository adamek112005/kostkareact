import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeAccountState, decodeSolve, encodeAccountState, encodeSolve, encodeStoredSolve } from './solveCodec.js';
import { buildReconstruction } from '../domain/reconstruction.js';
import { reconstructionSource } from '../domain/reconstructionEdits.js';
import { NEW_SOLVE_MOVE_FORMAT, prepareNewSolveMoves } from '../domain/newSolveMoves.js';
import { areMovesNearlySimultaneous } from '../domain/sliceInference.js';
import { groupStageMoves } from '../domain/reconstruction.js';

const moves = Array.from({ length: 70 }, (_, index) => ({
  m: index % 2 ? "R'" : 'U', t: index * 157.25,
  localTimestamp: index % 4 ? 1700000.125 + index : null,
  cubeTimestamp: 123000.5 + index, ...(index % 7 === 0 ? { approximate: true } : {}),
}));

test('packing preserves timestamps, flags, edit metadata and missing properties exactly', () => {
  const solve = { id: 'one', time: 12.34, moves, reconstructionEdits: { version: 1, source: 'original', stages: { cross: 'R U' } }, cases: { o: [22, 400, 6] } };
  const packed = encodeSolve(solve);
  assert.notEqual(packed, solve);
  assert.ok(JSON.stringify(packed).length < JSON.stringify(solve).length);
  assert.deepEqual(decodeSolve(structuredClone(packed)), solve);
});

test('unknown, historical and future move formats remain unchanged', () => {
  for (const movesValue of ['R U', ['R', "U'"], [{ m: 'R', t: 1, future: 'keep' }, { m: 'U', t: 2 }], [{ m: 'R', t: undefined }, { m: 'U' }]]) {
    const solve = { id: 2, moves: movesValue };
    assert.equal(encodeSolve(solve), solve);
    assert.deepEqual(decodeSolve(solve), solve);
  }
});

test('delta encoding preserves exact integer and floating-point clock values', () => {
  const solve = { moves: Array.from({ length: 60 }, (_, i) => ({ m: 'R', t: i * 123, localTimestamp: i === 0 ? -0 : 120000.1 + i * 0.2, cubeTimestamp: 45000 + i * 123 })) };
  const packed = encodeSolve(solve);
  assert.ok(packed.moves.__cubert_compact_moves_v2);
  assert.deepEqual(decodeSolve(structuredClone(packed)), solve);
  assert.ok(Object.is(decodeSolve(packed).moves[0].localTimestamp, -0));
});

test('earlier compact records remain readable', () => {
  const packed = { moves: { __cubert_compact_moves_v1: [[3, 'R', 0], [3, 'U', 200]] } };
  assert.deepEqual(decodeSolve(packed), { moves: [{ m: 'R', t: 0 }, { m: 'U', t: 200 }] });
});

test('bad compressed data fails rather than silently dropping a result', () => {
  assert.throws(() => decodeSolve({ moves: { __cubert_compact_moves_v1: [[3, 'R']] } }), /Invalid compressed/);
});

test('account history and pending operations round trip without dropping synchronization metadata', () => {
  const solve = { id: 'one', moves, __cube_clock: { phone: 2 } };
  const state = { initialized: true, solves: [solve], pending: { one: { token: 't', solve } }, syncCursor: '12', deletedIds: ['old'] };
  const packed = encodeAccountState(state);
  assert.equal(packed.pending.one.__cubert_pending_solve_ref_v1, 'one');
  assert.deepEqual(decodeAccountState(structuredClone(packed)), state);
});

test('a pending older version remains independent of the current solve', () => {
  const current = { id: 'one', moves, plus2: true }, old = { id: 'one', moves, plus2: false };
  const state = { initialized: true, solves: [current], pending: { one: { token: 't', solve: old } } };
  const packed = encodeAccountState(state);
  assert.ok(packed.pending.one.solve);
  assert.deepEqual(decodeAccountState(structuredClone(packed)), state);
});

test('packing an old solve preserves reconstruction, recorded clocks and edit source', () => {
  const solve = { id: 'legacy', time: 1.5, scramble: "U' R", moves: [
    { m: "R'", t: 0, localTimestamp: 123456.125, cubeTimestamp: 45000 },
    { m: 'U', t: 1500, localTimestamp: 124956.125, cubeTimestamp: 46500, approximate: true },
  ], reconstructionEdits: { version: 1, source: 'old', stages: { cross: "R' U" } } };
  const restored = decodeSolve(structuredClone(encodeSolve(solve)));
  assert.deepEqual(restored, solve);
  assert.equal(reconstructionSource(restored), reconstructionSource(solve));
  assert.deepEqual(buildReconstruction(restored), buildReconstruction(solve));
});

test('new results store timed pairs and retain approximate and slice-detection information', () => {
  const raw = [{ m: 'R', t: 0, localTimestamp: 10, cubeTimestamp: 100 }, { m: "L'", t: 20, localTimestamp: 11, cubeTimestamp: 120 }, { m: 'U', t: 200, localTimestamp: 210, cubeTimestamp: 300, approximate: true }];
  const solve = { id: 'new', time: 0.2, scramble: "U'", moveFormat: NEW_SOLVE_MOVE_FORMAT, moves: prepareNewSolveMoves(raw), cases: { o: [22, 200, 3] } };
  const packed = encodeSolve(solve);
  assert.deepEqual(packed.moves, [['R', 0, false, true], ["L'", 20], ['U', 200, true]]);
  const restored = decodeSolve(structuredClone(packed));
  assert.deepEqual(restored, solve);
  assert.equal(areMovesNearlySimultaneous(restored.moves[0], restored.moves[1]), areMovesNearlySimultaneous(raw[0], raw[1]));
  assert.ok(!JSON.stringify(packed).includes('localTimestamp'));
  assert.ok(!JSON.stringify(packed).includes('cubeTimestamp'));
});

test('two clocks can veto a misleading short t gap after the clocks are removed', () => {
  const raw = [{ m: 'R', t: 0, localTimestamp: 10, cubeTimestamp: 100 }, { m: "L'", t: 1, localTimestamp: 200, cubeTimestamp: 200 }];
  const moves = prepareNewSolveMoves(raw);
  assert.equal(moves[0].simultaneousWithNext, false);
  assert.equal(areMovesNearlySimultaneous(moves[0], moves[1]), false);
});

test('double slice inference retains the original clock decision across grouped moves', () => {
  const raw = [{ m: 'R', t: 0, localTimestamp: 10, cubeTimestamp: 100 }, { m: 'R', t: 1, localTimestamp: 10, cubeTimestamp: 101 }, { m: "L'", t: 15, localTimestamp: 11, cubeTimestamp: 115 }, { m: "L'", t: 16, localTimestamp: 11, cubeTimestamp: 116 }];
  const before = groupStageMoves(raw, 0, raw.length, { inferSlices: true });
  const solve = { moveFormat: NEW_SOLVE_MOVE_FORMAT, moves: prepareNewSolveMoves(raw) };
  const restored = decodeSolve(encodeSolve(solve)).moves.map((move, recordedIndex) => ({ ...move, recordedIndex }));
  const after = groupStageMoves(restored, 0, restored.length, { inferSlices: true });
  assert.deepEqual(after.map(step => [step.label, step.start, step.end]), before.map(step => [step.label, step.start, step.end]));
});

test('binary storage preserves exact moves, timing flags, metadata and reconstruction', () => {
  const timed = Array.from({ length: 80 }, (_, i) => ({ m: ['R', "L'", 'U2', 'M', 'r', "x'"][i % 6], t: i * 147, ...(i === 3 ? { approximate: true } : {}), ...(i === 4 ? { simultaneousWithNext: false } : {}), ...(i === 5 ? { simultaneousWithSecondNext: true } : {}) }));
  const solve = { id: 'precise', time: 12.34, ms: 12347, solvedAt: '2026-12-17T15:22:13.123Z', scramble: 'R U', moveFormat: NEW_SOLVE_MOVE_FORMAT, moves: timed, cases: { o: [22, 400, 6] }, plus2: true, reconstructionEdits: { version: 1, source: 'keep', stages: { cross: 'R U' } } };
  const stored = encodeStoredSolve(solve);
  const binary = stored.moves.__cubert_binary_moves_v1;
  assert.ok(binary.data instanceof Uint8Array);
  assert.ok(binary.data.byteLength + 64 < JSON.stringify(encodeSolve(solve).moves).length);
  const restored = decodeSolve(structuredClone(stored));
  assert.deepEqual(restored, solve);
  assert.deepEqual(buildReconstruction(restored), buildReconstruction(solve));
  assert.equal(reconstructionSource(restored), reconstructionSource(solve));
  binary.data[0] ^= 1;
  assert.throws(() => decodeSolve(stored), /Invalid compressed/);
});

test('binary storage falls back for fractional times, unknown moves and future fields', () => {
  for (const move of [{ m: 'R', t: 1.125 }, { m: 'unsupported', t: 1 }, { m: 'R', t: 1, future: 'keep' }, { m: 'R', t: -0 }]) {
    const solve = { moveFormat: NEW_SOLVE_MOVE_FORMAT, moves: Array.from({ length: 80 }, () => ({ ...move })) };
    assert.deepEqual(decodeSolve(structuredClone(encodeStoredSolve(solve))), solve);
  }
});

test('binary times preserve the full safe integer range and changes of direction', () => {
  const moves = Array.from({ length: 80 }, (_, i) => ({ m: i % 2 ? 'R' : 'U', t: i === 1 ? Number.MAX_SAFE_INTEGER : i === 2 ? 0 : i * 10 }));
  const solve = { moveFormat: NEW_SOLVE_MOVE_FORMAT, moves };
  assert.deepEqual(decodeSolve(structuredClone(encodeStoredSolve(solve))), solve);
});
