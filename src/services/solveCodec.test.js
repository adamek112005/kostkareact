import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeAccountState, decodeSolve, encodeAccountState, encodeSolve } from './solveCodec.js';
import { buildReconstruction } from '../domain/reconstruction.js';
import { reconstructionSource } from '../domain/reconstructionEdits.js';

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
