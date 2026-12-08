import test from 'node:test';
import assert from 'node:assert/strict';
import { cubeSerial, compareCubeSerial } from './cubeSerial.js';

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
