import test from 'node:test';
import assert from 'node:assert/strict';
import { createCubeDiagnostics } from './cubeDiagnostics.js';

test('diagnostic log is bounded, redacts MAC addresses and returns copies', () => {
  const log = createCubeDiagnostics({ limit: 2, now: () => 0 });
  log.record('connect');
  log.record('move', { move: 'M', serial: 3, details: 'device AA:BB:CC:DD:EE:FF' });
  log.record('disconnect', { reason: 'user' });
  const result = log.snapshot();
  assert.equal(result.discarded, 1);
  assert.equal(result.entries.length, 2);
  assert.equal(result.entries[0].details, 'device [redacted]');
  result.entries[0].move = 'changed';
  assert.equal(log.snapshot().entries[0].move, 'M');
  log.clear();
  assert.deepEqual(log.snapshot().entries, []);
  assert.equal(log.snapshot().discarded, 0);
});
