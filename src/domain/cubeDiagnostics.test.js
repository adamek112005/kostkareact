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

test('summary retains delays, gaps and native status across log wrap without device identifiers', () => {
  const log = createCubeDiagnostics({ limit: 3 });
  log.record('protocol', { generation: 4 });
  log.record('move_queued', { pending: 25 });
  log.record('move_processed', { lagMs: 451, recovered: true });
  log.record('move_gap_resolved');
  log.record('gatt_disconnect_event', { gattStatus: 8, deviceId: 'private' });
  log.record('disconnect', { reason: 'bluetooth', deviceName: 'private' });
  const data = log.snapshot();
  assert.equal(data.summary.lastGattStatus, 8);
  assert.equal(data.summary.recovered, 1);
  assert.equal(data.summary.maxQueue, 25);
  assert.equal(data.summary.maxQueueDelayMs, 451);
  assert.equal(data.summary.resolvedGaps, 1);
  assert.equal(data.entries.at(-1).type, 'disconnect');
  assert.ok(!JSON.stringify(data).includes('private'));
  log.clear();
  assert.equal(log.snapshot().summary.maxQueue, 0);
});
