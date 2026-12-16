import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteCloudSolve, readCloudChanges, readCloudRevision, readCloudSnapshot, readCloudSolves, uploadCloudSolves } from './cloudSolves.js';

test('reads every page and restricts requests to the signed-in user', async () => {
  const all = Array.from({ length: 501 }, (_, id) => ({ solve_id: String(id).padStart(3, '0'), solve: { id: String(id).padStart(3, '0') } }));
  const ranges = [], filters = [];
  const client = { from: () => { let after = null; return { select() { return this; }, eq(key, value) { filters.push([key, value]); return this; }, order() { return this; }, gt(key, value) { after = value; return this; }, async range(start, end) { ranges.push([start, end]); return { data: all.filter(row => after === null || row.solve_id > after).slice(start, end + 1), error: null }; } }; } };
  const result = await readCloudSolves(client, 'user-1');
  assert.equal(result.length, 501);
  assert.deepEqual(ranges, [[0, 499], [0, 499]]);
  assert.deepEqual(filters, [['user_id', 'user-1'], ['user_id', 'user-1']]);
});

test('reads revisions as strings, keeps large cursors exact and rejects invalid pages', async () => {
  const rows = [{ solve_id: 'a', solve: { id: 'a' }, sync_revision: '9007199254740993' }];
  const client = { async rpc(name, args) {
    if (name === 'cube_sync_revision') return { data: '9007199254740992', error: null };
    assert.deepEqual(args, { p_after: '9007199254740992', p_limit: 500 });
    return { data: rows, error: null };
  } };
  assert.equal(await readCloudRevision(client), '9007199254740992');
  assert.deepEqual(await readCloudChanges(client, '9007199254740992'), { solves: [{ id: 'a' }], cursor: '9007199254740993', hasMore: false });
  rows[0].sync_revision = '9007199254740992';
  await assert.rejects(readCloudChanges(client, '9007199254740992'), /order/);
  await assert.rejects(readCloudChanges(client, 'bad'), /cursor/);
});

test('snapshot takes the revision before the baseline and falls back only for a missing migration', async () => {
  const events = [];
  const client = { async rpc() { events.push('revision'); return { data: '12', error: null }; }, from() { return { select() { return this; }, eq() { return this; }, order() { return this; }, async range() { events.push('baseline'); return { data: [], error: null }; } }; } };
  assert.deepEqual(await readCloudSnapshot(client, 'user'), { solves: [], cursor: '12' });
  assert.deepEqual(events, ['revision', 'baseline']);
  assert.equal(await readCloudRevision({ rpc: async () => ({ error: { code: 'PGRST202' } }) }), null);
  await assert.rejects(readCloudRevision({ rpc: async () => ({ error: new Error('offline') }) }), /offline/);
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
