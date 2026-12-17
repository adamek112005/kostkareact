import test from 'node:test';
import assert from 'node:assert/strict';
import { writeSolveRecords } from './solveRecords.js';

test('changing one result only writes its record and preserves all other keys', () => {
  const writes = [], deletes = [], store = { put: (value, key) => writes.push({ value, key }), delete: key => deletes.push(key) };
  const first = { id: 1, time: 12, moves: [{ m: 'R', t: 0.125 }] };
  const second = { id: 2, time: 13, reconstructionEdits: { cross: 'R U' } };
  const entries = [{ key: 'a', solve: first }, { key: 'b', solve: second }];
  const keys = writeSolveRecords(store, 'guest', entries, [second, { ...first, plus2: true }]);
  assert.deepEqual(keys, ['b', 'a']);
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].key, ['guest', 'a']);
  assert.deepEqual(writes[0].value, { ...first, plus2: true });
  assert.deepEqual(deletes, []);
});
