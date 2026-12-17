import test from 'node:test';
import assert from 'node:assert/strict';
import { calibrateSolveMoves } from './calibrateSolveMoves.js';

const sample = [
  { m: 'R', t: 0, cubeTimestamp: 1000, localTimestamp: 5000 },
  { m: 'U', t: 530, cubeTimestamp: 1500, localTimestamp: 5525 },
  { m: 'F', t: 1100, cubeTimestamp: 2000, localTimestamp: 6050 },
  { m: "R'", t: 1600, cubeTimestamp: 2500, localTimestamp: 6575 },
];
test('fits cube clock to host and updates per-move times and total consistently', () => {
  const result = calibrateSolveMoves(sample, 1600);
  assert.equal(result.method, 'cube-calibrated');
  assert.equal(result.duration, 1575);
  assert.deepEqual(result.moves.map(move => move.t), [0, 525, 1050, 1575]);
  assert.equal(result.moves.at(-1).cubeTimestamp, 2500);
  assert.equal(sample[1].t, 530);
});
test('uses real cube timestamp for recovered move with no host timestamp', () => {
  const moves = sample.map(move => ({ ...move }));
  moves[1].localTimestamp = null; moves[1].approximate = true;
  const result = calibrateSolveMoves(moves, 1600);
  assert.equal(result.moves[1].t, 525);
  assert.equal(result.moves[1].approximate, undefined);
});
test('missing cube timestamps are interpolated and marked approximate', () => {
  const moves = sample.map(move => ({ ...move }));
  moves[1].cubeTimestamp = null; moves[1].localTimestamp = null; moves[1].approximate = true;
  const result = calibrateSolveMoves(moves, 1600);
  assert.equal(result.method, 'cube-calibrated');
  assert.equal(result.moves[1].approximate, true);
  assert.ok(result.moves[1].t > 0 && result.moves[1].t < result.moves[2].t);
});

test('a late history response cannot place untimed moves on the next live move', () => {
  const missing = { m: 'U', localTimestamp: null, cubeTimestamp: null, t: 525, approximate: true };
  const result = calibrateSolveMoves([sample[0], missing, missing, sample[1], sample[2], sample[3]], 1575);
  assert.deepEqual(result.moves.slice(0, 4).map(m => m.t), [0, 175, 350, 525]);
  assert.ok(result.moves[1].approximate && result.moves[2].approximate);
});

test('even host fallback interpolates untimed history and preserves a real host timestamp', () => {
  const moves = [0, 90, 90, 90, 170].map((t, i) => ({ m: 'L', t, localTimestamp: i === 1 || i === 2 ? null : 800 + t, cubeTimestamp: null }));
  const result = calibrateSolveMoves(moves, 170);
  assert.deepEqual(result.moves.map(m => m.t), [0, 30, 60, 90, 170]);
  assert.equal(result.moves[1].approximate, true);
  assert.equal(moves[1].t, 90);
});
test('falls back safely when clocks are missing, reset, inconsistent or duration is implausible', () => {
  assert.equal(calibrateSolveMoves(sample.slice(0, 2), 530).method, 'host');
  assert.equal(calibrateSolveMoves(sample.map(move => ({ ...move, cubeTimestamp: null })), 1600).method, 'host');
  assert.equal(calibrateSolveMoves(sample.map((move, i) => ({ ...move, cubeTimestamp: i === 2 ? 10 : move.cubeTimestamp })), 1600).method, 'host');
  assert.equal(calibrateSolveMoves(sample, 10000).method, 'host');
  assert.equal(calibrateSolveMoves(null).method, 'host');
});
