import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteCloudSolve, readCloudSolves, uploadCloudSolves } from './cloudSolves.js';

test('reads every page and restricts requests to the signed-in user', async () => {
  const all = Array.from({ length: 501 }, (_, id) => ({ solve_id: String(id), solve: { id } }));
  const ranges = [], filters = [];
  const query = { select() { return this; }, eq(key, value) { filters.push([key, value]); return this; }, order() { return this; }, async range(start, end) { ranges.push([start, end]); return { data: all.slice(start, end + 1), error: null }; } };
  const result = await readCloudSolves({ from: () => query }, 'user-1');
  assert.equal(result.length, 501);
  assert.deepEqual(ranges, [[0, 499], [500, 999]]);
  assert.deepEqual(filters, [['user_id', 'user-1'], ['user_id', 'user-1']]);
});

test('uploads in bounded batches and reports errors', async () => {
  const batches = [];
  const client = { from: () => ({ async upsert(rows, options) { batches.push({ rows, options }); return { error: null }; } }) };
  await uploadCloudSolves(client, 'user-1', Array.from({ length: 201 }, (_, id) => ({ id })));
  assert.deepEqual(batches.map(batch => batch.rows.length), [200, 1]);
  assert.equal(batches[0].rows[0].user_id, 'user-1');
  assert.equal(batches[0].options.onConflict, 'user_id,solve_id');
  await assert.rejects(uploadCloudSolves(client, null, [{ id: 1 }]));
  await assert.rejects(readCloudSolves({ from: () => ({ select() { return this; }, eq() { return this; }, order() { return this; }, async range() { return { error: new Error('offline') }; } }) }, 'user-1'), /offline/);
});

test('deletes only the selected account and result', async () => {
  const filters = [];
  const query = { delete() { return this; }, eq(key, value) { filters.push([key, value]); return filters.length === 2 ? Promise.resolve({ error: null }) : this; } };
  await deleteCloudSolve({ from: () => query }, 'user-1', 42);
  assert.deepEqual(filters, [['user_id', 'user-1'], ['solve_id', '42']]);
});
