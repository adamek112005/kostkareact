import test from 'node:test';
import assert from 'node:assert/strict';
import { moveEventTime, queuedMoveTime } from './cubeMoveTime.js';

test('a late live notification uses the next measured cube time instead of collapsing two turns together', () => {
  const state = { lastMoveAt: 1000, lastCubeTimestamp: 250, pendingMoves: new Map([[4, { cubeTimestamp: 450, localTimestamp: 1200 }]]) };
  const time = queuedMoveTime({ serial: 3, at: 1450, localTimestamp: 1450, cubeTimestamp: 330 }, state);
  assert.equal(time.at, 1080);
  assert.ok(time.approximate);
});

test('uses real host timestamp for normal moves', () => {
  assert.deepEqual(moveEventTime({ localTimestamp: 1010, cubeTimestamp: 60 }, 1020, 1000, 50), { at: 1010, cubeTime: 60, approximate: false });
});
test('keeps recovered moves and uses cube-clock deltas when available', () => {
  assert.deepEqual(moveEventTime({ localTimestamp: null, cubeTimestamp: 150 }, 2000, 1000, 100), { at: 1050, cubeTime: 150, approximate: true });
});
test('missing or invalid cube clocks fall back to reception without moving backwards', () => {
  assert.equal(moveEventTime({ localTimestamp: null, cubeTimestamp: null }, 2000, 1000, null).at, 2000);
  assert.equal(moveEventTime({ localTimestamp: null, cubeTimestamp: 50 }, 2000, 1000, 100).at, 2000);
  assert.equal(moveEventTime({ localTimestamp: 900 }, 2000, 1000, null).at, 1000);
});
test('an omitted host timestamp is treated as approximate, not as exact', () => {
  assert.deepEqual(moveEventTime({ cubeTimestamp: 150 }, 2000, 1000, 100), { at: 1050, cubeTime: 150, approximate: true });
});
