import test from 'node:test';
import assert from 'node:assert/strict';
import { cubeSerial, compareCubeSerial, shouldRebaseInitialSerial } from './cubeSerial.js';
import { SOLVED_FACELETS } from './cubeEngine.js';

test('normalizes hardware and recovered history counters to the same cycle', () => {
  assert.equal(cubeSerial(256), 0);
  assert.equal(cubeSerial(511), 255);
  assert.equal(cubeSerial(65535), 255);
  assert.equal(cubeSerial(null), null);
  assert.equal(cubeSerial(-1), null);
});
test('distinguishes ahead and stale snapshots across counter rollover', () => {
  assert.equal(compareCubeSerial(256, 255), 'ahead');
  assert.equal(compareCubeSerial(255, 256), 'older');
  assert.equal(compareCubeSerial(512, 0), 'same');
  assert.equal(compareCubeSerial(20, 19), 'ahead');
  assert.equal(compareCubeSerial(19, 20), 'older');
  assert.equal(compareCubeSerial(null, 20), 'unknown');
});

test('rebases a large startup counter jump only when the solved cube has no observed scramble', () => {
  const state = { phase: 'scrambling', facelets: SOLVED_FACELETS, lastSerial: 59, lastMoveAt: 0, serials: [], pendingMoves: [], tracker: { performed: [] } };
  const check = (changed, facelets = SOLVED_FACELETS, serial = 89) => shouldRebaseInitialSerial({ ...state, ...changed }, facelets, serial, SOLVED_FACELETS);
  assert.equal(check({}), true);
  assert.equal(check({ lastSerial: 245 }, SOLVED_FACELETS, 20), true);
  assert.equal(check({ phase: 'running' }), false);
  assert.equal(check({ needsReset: true }), false);
  assert.equal(check({ resetting: true }), false);
  assert.equal(check({ lastMoveAt: 10 }), false);
  assert.equal(check({ serials: [59] }), false);
  assert.equal(check({ pendingMoves: [{ serial: 60 }] }), false);
  assert.equal(check({ tracker: { performed: [{}] } }), false);
  assert.equal(check({}, 'different'), false);
  assert.equal(check({ facelets: 'different' }), false);
  assert.equal(check({}, SOLVED_FACELETS, 60), false);
  assert.equal(check({}, SOLVED_FACELETS, 58), false);
  assert.equal(check({ lastSerial: null }), false);
});
