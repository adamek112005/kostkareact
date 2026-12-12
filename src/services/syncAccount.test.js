import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { createAccountSolveStorage } from './accountSolveStorage.js';
import { syncAccount } from './syncAccount.js';
import { reconstructionSource } from '../domain/reconstructionEdits.js';
import { exportBackup, parseBackup } from '../domain/backup.js';

function cloud() {
  const rows = new Map();
  let online = true;
  const client = { from() { return {
    async upsert(values) { if (!online) return { error: new Error('offline') }; for (const row of values) rows.set(row.solve_id, row); return { error: null }; },
    select() { return this; }, eq() { return this; }, order() { return this; },
    async range(start, end) { if (!online) return { error: new Error('offline') }; return { data: [...rows.values()].sort((a, b) => a.solve_id.localeCompare(b.solve_id)).slice(start, end + 1), error: null }; },
  }; } };
  return { client, rows, setOnline(value) { online = value; } };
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
