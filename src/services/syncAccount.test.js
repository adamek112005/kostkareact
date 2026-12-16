import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { createAccountSolveStorage } from './accountSolveStorage.js';
import { syncAccount } from './syncAccount.js';
import { reconstructionSource } from '../domain/reconstructionEdits.js';
import { exportBackup, parseBackup } from '../domain/backup.js';

function cloud() {
  const rows = new Map();
  let online = true, revision = 0;
  const transfers = { snapshots: 0, changes: [] };
  const client = { from() { let after = null; return {
    async upsert(values) { if (!online) return { error: new Error('offline') }; for (const row of values) rows.set(row.solve_id, { ...row, sync_revision: String(++revision) }); return { error: null }; },
    select() { return this; }, eq() { return this; }, order() { return this; }, gt(key, value) { after = value; return this; },
    async range(start, end) { if (!online) return { error: new Error('offline') }; transfers.snapshots++; return { data: [...rows.values()].sort((a, b) => a.solve_id.localeCompare(b.solve_id)).filter(row => after === null || row.solve_id > after).slice(start, end + 1), error: null }; },
  }; }, async rpc(name, args) {
    if (!online) return { error: new Error('offline') };
    if (name === 'cube_sync_revision') return { data: String(revision), error: null };
    if (name === 'cube_sync_changes') {
      const data = [...rows.values()].filter(row => BigInt(row.sync_revision) > BigInt(args.p_after)).sort((a, b) => Number(BigInt(a.sync_revision) - BigInt(b.sync_revision))).slice(0, args.p_limit);
      transfers.changes.push(data.length);
      return { data, error: null };
    }
    throw new Error('Unknown RPC');
  } };
  return { client, rows, transfers, setOnline(value) { online = value; } };
}

test('reconstruction corrections synchronize and export without altering recorded moves', async () => {
  const remote = cloud();
  const phone = createAccountSolveStorage('user', { indexedDB: new IDBFactory() });
  const desktop = createAccountSolveStorage('user', { indexedDB: new IDBFactory() });
  const solve = { id: 'one', time: 12, scramble: 'R', moves: [{ m: "R'", t: 1200 }] };
  await phone.initialize([], [solve]);
  await syncAccount(phone, remote.client, 'user');
  await desktop.initialize([...remote.rows.values()].map(row => row.solve), []);
  const reconstructionEdits = { version: 1, source: reconstructionSource(solve), stages: { '0:cross': "x R'" } };
  await phone.mutate(solves => ({ solves: solves.map(item => ({ ...item, reconstructionEdits })) }));
  await syncAccount(phone, remote.client, 'user');
  const result = (await syncAccount(desktop, remote.client, 'user'))[0];
  assert.deepEqual(result.reconstructionEdits, reconstructionEdits);
  assert.deepEqual(result.moves, solve.moves);
  assert.deepEqual(parseBackup(exportBackup([result]))[0].reconstructionEdits, reconstructionEdits);
});

test('uploads offline changes later and synchronizes edits and deletions between devices', async () => {
  const remote = cloud();
  const phone = createAccountSolveStorage('user', { indexedDB: new IDBFactory() });
  const desktop = createAccountSolveStorage('user', { indexedDB: new IDBFactory() });
  await phone.initialize([], [{ id: 1, time: 12, moves: [{ m: 'R', t: 0 }] }]);
  remote.setOnline(false);
  await assert.rejects(syncAccount(phone, remote.client, 'user'), /offline/);
  assert.equal((await phone.pending()).length, 1);
  remote.setOnline(true);
  await syncAccount(phone, remote.client, 'user');
  assert.equal((await phone.pending()).length, 0);
  await desktop.initialize([...remote.rows.values()].map(row => row.solve), []);
  assert.equal((await desktop.existing())[0].moves[0].m, 'R');
  await desktop.mutate(solves => ({ solves: solves.map(s => ({ ...s, plus2: true })) }));
  await syncAccount(desktop, remote.client, 'user');
  assert.equal((await syncAccount(phone, remote.client, 'user'))[0].plus2, true);
  await phone.mutate(() => ({ solves: [] }));
  await syncAccount(phone, remote.client, 'user');
  assert.deepEqual(await syncAccount(desktop, remote.client, 'user'), []);
});

test('an aborted synchronization leaves its queued result intact', async () => {
  const remote = cloud();
  const account = createAccountSolveStorage('user', { indexedDB: new IDBFactory() });
  await account.initialize([], [{ id: 1, time: 12 }]);
  assert.equal(await syncAccount(account, remote.client, 'user', () => false), null);
  assert.equal((await account.pending()).length, 1);
});

test('a change made during an upload is sent after the earlier version', async () => {
  const remote = cloud();
  const account = createAccountSolveStorage('user', { indexedDB: new IDBFactory() });
  await account.initialize([], [{ id: 1, time: 12 }]);
  let release, started;
  const waiting = new Promise(resolve => { release = resolve; });
  const entered = new Promise(resolve => { started = resolve; });
  const originalFrom = remote.client.from;
  let first = true;
  remote.client.from = (...args) => {
    const table = originalFrom(...args), originalUpsert = table.upsert;
    table.upsert = async values => {
      if (first) { first = false; started(); await waiting; }
      return originalUpsert(values);
    };
    return table;
  };
  const sync = syncAccount(account, remote.client, 'user');
  await entered;
  await account.mutate(solves => ({ solves: solves.map(s => ({ ...s, plus2: true })) }));
  release();
  await sync;
  assert.equal(remote.rows.get('1').solve.plus2, true);
  assert.equal((await account.pending()).length, 0);
});

test('after initialization an unchanged sync downloads no solves; changes and tombstones propagate', async () => {
  const remote = cloud();
  const phone = createAccountSolveStorage('user', { indexedDB: new IDBFactory() });
  const desktop = createAccountSolveStorage('user', { indexedDB: new IDBFactory() });
  await phone.initialize([], Array.from({ length: 510 }, (_, id) => ({ id: String(id).padStart(3, '0'), time: 12 })));
  await syncAccount(phone, remote.client, 'user');
  await desktop.initialize([], []);
  assert.equal((await syncAccount(desktop, remote.client, 'user')).length, 510);
  const snapshots = remote.transfers.snapshots;
  await syncAccount(desktop, remote.client, 'user');
  assert.equal(remote.transfers.snapshots, snapshots);
  assert.equal(remote.transfers.changes.at(-1), 0);
  await phone.mutate(solves => ({ solves: solves.filter(s => s.id !== '001').map(s => s.id === '002' ? { ...s, plus2: true } : s) }));
  await syncAccount(phone, remote.client, 'user');
  const synced = await syncAccount(desktop, remote.client, 'user');
  assert.equal(synced.length, 509);
  assert.equal(synced.find(s => s.id === '002').plus2, true);
  assert.equal(synced.some(s => s.id === '001'), false);
  assert.equal(remote.transfers.changes.at(-1), 2);
});

test('cursor and merged changes commit atomically, retaining unuploaded local edits', async () => {
  const store = createAccountSolveStorage('user', { indexedDB: new IDBFactory() });
  await store.initialize([{ id: 'a', time: 10 }], [], '5');
  await store.mutate(solves => ({ solves: solves.map(s => ({ ...s, plus2: true })) }));
  assert.equal(await store.mergeRemoteChanges([{ id: 'a', time: 11 }], '6', '4'), null);
  assert.equal(await store.syncCursor(), '5');
  await store.mergeRemoteChanges([{ id: 'a', time: 11 }, { id: 'b', time: 12 }], '7', '5');
  assert.equal(await store.syncCursor(), '7');
  assert.equal((await store.existing()).find(s => s.id === 'a').plus2, true);
  assert.equal((await store.pending()).length, 1);
});

test('a failed later page resumes from the last committed page without losing results', async () => {
  const remote = cloud();
  const store = createAccountSolveStorage('user', { indexedDB: new IDBFactory() });
  await store.initialize([], [], '0');
  await remote.client.from('cube_solves').upsert(Array.from({ length: 1001 }, (_, id) => ({ solve_id: String(id), solve: { id: String(id), time: 12 } })));
  const rpc = remote.client.rpc;
  let fail = true;
  remote.client.rpc = async (name, args) => {
    if (name === 'cube_sync_changes' && args.p_after === '500' && fail) { fail = false; return { error: new Error('offline') }; }
    return rpc(name, args);
  };
  await assert.rejects(syncAccount(store, remote.client, 'user'), /offline/);
  assert.equal(await store.syncCursor(), '500');
  assert.equal((await store.existing()).length, 500);
  assert.equal((await syncAccount(store, remote.client, 'user')).length, 1001);
  assert.equal(await store.syncCursor(), '1001');
  assert.equal(remote.transfers.snapshots, 0);
});

test('an update racing with the initial baseline is received after its watermark', async () => {
  const remote = cloud();
  await remote.client.from('cube_solves').upsert([{ solve_id: 'a', solve: { id: 'a', time: 10 } }]);
  const store = createAccountSolveStorage('user', { indexedDB: new IDBFactory() });
  await store.initialize([], []);
  const from = remote.client.from;
  let changed = false;
  remote.client.from = (...args) => {
    const table = from(...args), range = table.range;
    table.range = async (...rangeArgs) => {
      const result = await range(...rangeArgs);
      if (!changed) { changed = true; await from('cube_solves').upsert([{ solve_id: 'a', solve: { id: 'a', time: 11 } }]); }
      return result;
    };
    return table;
  };
  assert.equal((await syncAccount(store, remote.client, 'user'))[0].time, 11);
  assert.equal(await store.syncCursor(), '2');
});

test('an older database schema keeps legacy synchronization working', async () => {
  const remote = cloud();
  remote.client.rpc = async () => ({ error: { code: 'PGRST202' } });
  const store = createAccountSolveStorage('user', { indexedDB: new IDBFactory() });
  await store.initialize([], [{ id: 'legacy', time: 12 }]);
  assert.equal((await syncAccount(store, remote.client, 'user'))[0].id, 'legacy');
  assert.equal(await store.syncCursor(), null);
  assert.equal((await store.pending()).length, 0);
});

test('changes moving between pages are read at their newer revision', async () => {
  const remote = cloud();
  const store = createAccountSolveStorage('user', { indexedDB: new IDBFactory() });
  await store.initialize([], [], '0');
  await remote.client.from('cube_solves').upsert(Array.from({ length: 501 }, (_, id) => ({ solve_id: String(id), solve: { id: String(id), time: 12 } })));
  const rpc = remote.client.rpc;
  let changed = false;
  remote.client.rpc = async (name, args) => {
    const result = await rpc(name, args);
    if (name === 'cube_sync_changes' && args.p_after === '0' && !changed) {
      changed = true;
      await remote.client.from('cube_solves').upsert([{ solve_id: '500', solve: { id: '500', time: 9 } }]);
    }
    return result;
  };
  const solves = await syncAccount(store, remote.client, 'user');
  assert.equal(solves.length, 501);
  assert.equal(solves.find(s => s.id === '500').time, 9);
  assert.equal(await store.syncCursor(), '502');
});
