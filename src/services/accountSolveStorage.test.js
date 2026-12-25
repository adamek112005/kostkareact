import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { createAccountSolveStorage } from './accountSolveStorage.js';
import { encodeAccountState, encodeSolve } from './solveCodec.js';
import { NEW_SOLVE_MOVE_FORMAT } from '../domain/newSolveMoves.js';

test('existing account data and pending versions are compacted without changing the saved results', async () => {
  const indexedDB = new IDBFactory(), name = 'legacy-account';
  const solve = { id: 'one', time: 12.34, moves: Array.from({ length: 60 }, (_, i) => ({ m: i % 2 ? 'R' : 'U', t: i * 120, localTimestamp: 123000.125 + i, cubeTimestamp: 56000 + i })) };
  const state = { initialized: true, solves: [solve], pending: { one: { token: 'keep', solve } }, syncCursor: '4' };
  const seed = await new Promise((resolve, reject) => { const request = indexedDB.open(name, 1); request.onupgradeneeded = () => request.result.createObjectStore('accounts'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  await new Promise((resolve, reject) => { const tx = seed.transaction('accounts', 'readwrite'); tx.objectStore('accounts').put(encodeAccountState(state), 'account'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  seed.close();
  const account = createAccountSolveStorage('account', { indexedDB, name });
  assert.deepEqual(await account.existing(), [solve]);
  assert.deepEqual(await account.pending(), [state.pending.one]);
  const db = await new Promise((resolve, reject) => { const request = indexedDB.open(name, 3); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const saved = await new Promise((resolve, reject) => { const request = db.transaction('accounts', 'readonly').objectStore('accounts').get('account'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const record = await new Promise((resolve, reject) => { const request = db.transaction('solve_records', 'readonly').objectStore('solve_records').get(['account', saved.__cubert_solve_keys_v2[0]]); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  assert.ok(record.moves.__cubert_compact_moves_v1 || record.moves.__cubert_compact_moves_v2);
  assert.equal(saved.pending.one.__cubert_pending_solve_ref_v1, 'one');
  assert.equal(saved.syncCursor, '4');
  assert.ok(JSON.stringify(saved).length + JSON.stringify(record).length < JSON.stringify(state).length);
  db.close();
});

test('an interrupted account migration leaves all old results and pending changes intact', async () => {
  const indexedDB = new IDBFactory(), name = 'failed-account-migration';
  const solve = { id: 'one', time: 12.34, moves: [{ m: 'R', t: 0.125 }, { m: 'U', t: 4.875 }], reconstructionEdits: { cross: 'R U' } };
  const state = encodeAccountState({ initialized: true, solves: [solve, { id: 'two', time: 9 }], pending: { one: { token: 'keep', solve } }, syncCursor: '4' });
  const seed = await new Promise((resolve, reject) => { const request = indexedDB.open(name, 1); request.onupgradeneeded = () => request.result.createObjectStore('accounts'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  await new Promise((resolve, reject) => { const tx = seed.transaction('accounts', 'readwrite'); tx.objectStore('accounts').put(state, 'account'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  seed.close();
  const account = createAccountSolveStorage('account', { indexedDB, name });
  const put = IDBObjectStore.prototype.put;
  let writes = 0;
  try {
    IDBObjectStore.prototype.put = function (...args) { if (this.name === 'solve_records' && ++writes === 2) throw new Error('simulated storage failure'); return put.apply(this, args); };
    await assert.rejects(account.existing(), /simulated storage failure/);
  } finally { IDBObjectStore.prototype.put = put; }
  const db = await new Promise((resolve, reject) => { const request = indexedDB.open(name, 3); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const old = await new Promise((resolve, reject) => { const request = db.transaction('accounts').objectStore('accounts').get('account'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const count = await new Promise((resolve, reject) => { const request = db.transaction('solve_records').objectStore('solve_records').count(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  assert.deepEqual(old, state);
  assert.equal(count, 0);
  db.close();
  assert.deepEqual(await account.existing(), [solve, { id: 'two', time: 9 }]);
  assert.deepEqual(await account.pending(), [{ token: 'keep', solve }]);
});

test('account recompression preserves pending operation references and metadata', async () => {
  const indexedDB = new IDBFactory(), name = 'binary-account';
  const solve = { id: 'one', time: 12, moveFormat: NEW_SOLVE_MOVE_FORMAT, moves: Array.from({ length: 60 }, (_, i) => ({ m: 'R', t: i * 120 })) };
  const state = { initialized: true, __cubert_solve_keys_v2: ['one-key'], pending: { one: { token: 'keep', __cubert_pending_solve_ref_v1: 'one' } }, syncCursor: '4' };
  const seed = await new Promise((resolve, reject) => { const request = indexedDB.open(name, 2); request.onupgradeneeded = () => { request.result.createObjectStore('accounts'); request.result.createObjectStore('solve_records'); }; request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  await new Promise((resolve, reject) => { const tx = seed.transaction(['accounts', 'solve_records'], 'readwrite'); tx.objectStore('accounts').put(state, 'account'); tx.objectStore('solve_records').put(encodeSolve(solve), ['account', 'one-key']); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  seed.close();
  const account = createAccountSolveStorage('account', { indexedDB, name });
  assert.deepEqual(await account.existing(), [solve]);
  assert.deepEqual(await account.pending(), [{ token: 'keep', solve }]);
  assert.equal(await account.syncCursor(), '4');
  const db = await new Promise((resolve, reject) => { const request = indexedDB.open(name, 3); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const record = await new Promise((resolve, reject) => { const request = db.transaction('solve_records').objectStore('solve_records').get(['account', 'one-key']); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  assert.ok(record.moves.__cubert_binary_moves_v1);
  db.close();
});

test('imports local history once and keeps accounts isolated', async () => {
  const indexedDB = new IDBFactory();
  const a = createAccountSolveStorage('a', { indexedDB });
  const b = createAccountSolveStorage('b', { indexedDB });
  const local = [{ id: 1, time: 12 }, { id: 2, time: 13 }];
  assert.equal((await a.initialize([], local)).length, 2);
  assert.equal((await a.pending()).length, 2);
  assert.equal((await a.initialize([], local)).length, 2);
  assert.deepEqual(await b.initialize([], []), []);
  assert.deepEqual(local, [{ id: 1, time: 12 }, { id: 2, time: 13 }]);
});

test('does not reimport deleted or duplicate results from a second device', async () => {
  const account = createAccountSolveStorage('a', { indexedDB: new IDBFactory() });
  const result = await account.initialize([{ id: 1, __cube_deleted: true }, { id: 2, time: 13, __cube_order: 2 }], [{ id: 1, time: 12 }, { id: 2, time: 13 }, { id: 3, time: 14 }]);
  assert.deepEqual(result.map(s => s.id), [2, 3]);
  assert.deepEqual((await account.pending()).map(item => item.solve.id), [3]);
});

test('queues edits and deletions atomically, retaining changes while an older upload finishes', async () => {
  const account = createAccountSolveStorage('a', { indexedDB: new IDBFactory() });
  await account.initialize([], [{ id: 1, time: 12 }]);
  const first = (await account.pending())[0];
  await account.mutate(solves => ({ solves: solves.map(s => ({ ...s, plus2: true })) }));
  await account.acknowledge(first.solve, first.token);
  assert.equal((await account.pending())[0].solve.plus2, true);
  await account.mutate(() => ({ solves: [] }));
  assert.equal((await account.pending())[0].solve.__cube_deleted, true);
  assert.deepEqual(await account.mergeRemote([{ id: 1, time: 12 }]), []);
});

test('merges remote changes while keeping local pending operations', async () => {
  const account = createAccountSolveStorage('a', { indexedDB: new IDBFactory() });
  await account.initialize([{ id: 1, time: 12, __cube_order: 1 }], []);
  await account.mutate(solves => ({ solves: [{ id: 2, time: 11 }, ...solves] }));
  const result = await account.mergeRemote([{ id: 1, time: 12, plus2: true, __cube_order: 1 }]);
  assert.deepEqual(result.map(s => s.id), [2, 1]);
  assert.equal(result[1].plus2, true);
});

test('imports new guest results once after the account was previously initialized', async () => {
  const account = createAccountSolveStorage('a', { indexedDB: new IDBFactory() });
  await account.initialize([], [{ id: 1, time: 12 }]);
  await account.mutate(solves => ({ solves: solves.map(s => ({ ...s, plus2: true })) }));
  const guest = [{ id: 1, time: 12 }, { id: 2, time: 14 }];
  assert.deepEqual((await account.importNewGuest(guest)).map(s => s.id), [2, 1]);
  assert.deepEqual((await account.importNewGuest(guest)).map(s => s.id), [2, 1]);
  assert.equal((await account.existing())[1].plus2, true);
});

test('preserves identical-looking solves with distinct IDs and resolves ID collisions', async () => {
  const account = createAccountSolveStorage('a', { indexedDB: new IDBFactory() });
  const remote = [{ id: 1, time: 12, scramble: 'R', moves: ['R'], plus2: true }];
  const guest = [
    { id: 1, time: 12, scramble: 'R', moves: ['R'] },
    { id: 2, time: 12, scramble: 'R', moves: ['R'] },
    { id: 2, time: 15, scramble: 'U', moves: ['U'] },
  ];
  const result = await account.initialize(remote, guest);
  assert.equal(result.length, 3);
  assert.equal(result[0].plus2, true);
  assert.equal(new Set(result.map(solve => String(solve.id))).size, 3);
  assert.deepEqual(result.map(solve => solve.time), [12, 12, 15]);
});

test('preserves repeated local attempts even when old IDs collide', async () => {
  const account = createAccountSolveStorage('a', { indexedDB: new IDBFactory() });
  const identical = { id: 1, time: 12, scramble: 'R', moves: ['R'] };
  const result = await account.initialize([], [identical, { ...identical }]);
  assert.equal(result.length, 2);
  assert.notEqual(result[0].id, result[1].id);
});

test('device identity persists and transfer receipt is atomic and idempotent', async () => {
  const account = createAccountSolveStorage('a', { indexedDB: new IDBFactory() });
  await account.initialize([{ id: 'a', time: 12 }, { id: 'b', time: 13 }], []);
  const id = await account.deviceId();
  assert.equal(await account.deviceId(), id);
  const first = await account.receiveTransfer('transfer-1', [{ id: 'c', time: 14 }], [{ id: 'b', clock: { phone: 1 } }]);
  assert.deepEqual(new Set(first.solves.map(solve => solve.id)), new Set(['a', 'c']));
  assert.equal((await account.receiveTransfer('transfer-1', [{ id: 'c', time: 14 }], ['a'])).alreadyProcessed, true);
  assert.deepEqual(new Set((await account.existing()).map(solve => solve.id)), new Set(['a', 'c']));
  assert.deepEqual((await account.transferSnapshot()).deleted.map(entry => entry.id), ['b']);
});

test('concurrent local edits survive incoming changes and deletions as visible conflicts', async () => {
  const account = createAccountSolveStorage('a', { indexedDB: new IDBFactory() });
  await account.initialize([{ id: 'a', time: 12 }, { id: 'b', time: 13 }], []);
  await account.mutate(solves => ({ solves: solves.map(solve => ({ ...solve, plus2: true })) }));
  const result = await account.receiveTransfer('incoming', [{ id: 'a', time: 12, dnf: true, __cube_clock: { phone: 1 } }], [{ id: 'b', clock: { phone: 1 } }]);
  assert.equal(result.conflicts, 2);
  assert.equal(result.solves.find(solve => solve.id === 'a').plus2, true);
  assert.equal(result.solves.find(solve => solve.id === 'b').plus2, true);
  assert.equal(result.solves.find(solve => solve.id === 'conflict:incoming:a').dnf, true);
  assert.equal((await account.pending()).length, 2);
});

test('a stale device cannot overwrite a result or deletion already transferred', async () => {
  const account = createAccountSolveStorage('a', { indexedDB: new IDBFactory() });
  await account.initialize([{ id: 'a', time: 12 }, { id: 'b', time: 13 }], []);
  await account.mutate(solves => ({ solves: solves.filter(solve => solve.id !== 'b').map(solve => ({ ...solve, plus2: true })) }));
  const sent = await account.transferSnapshot();
  await account.acknowledgeMany(sent.operations);
  const stale = await account.receiveTransfer('stale', [{ id: 'a', time: 12 }, { id: 'b', time: 13 }], []);
  assert.equal(stale.solves.find(solve => solve.id === 'a').plus2, true);
  assert.equal(stale.solves.some(solve => solve.id === 'b'), false);
});

test('a causally newer transferred edit replaces the old version', async () => {
  const account = createAccountSolveStorage('a', { indexedDB: new IDBFactory() });
  await account.initialize([{ id: 'a', time: 12, __cube_clock: { phone: 1 } }], []);
  const result = await account.receiveTransfer('newer', [{ id: 'a', time: 12, plus2: true, __cube_clock: { phone: 2 } }], []);
  assert.equal(result.conflicts, 0);
  assert.equal(result.solves[0].plus2, true);
});

test('conflicting old cloud versions are retained once instead of discarded during migration', async () => {
  const account = createAccountSolveStorage('a', { indexedDB: new IDBFactory() });
  await account.initialize([{ id: 'a', time: 12 }], []);
  await account.mutate(solves => ({ solves: solves.map(solve => ({ ...solve, plus2: true })) }));
  await account.mergeLegacyForTransfer([{ id: 'a', time: 12, dnf: true }]);
  await account.mergeLegacyForTransfer([{ id: 'a', time: 12, dnf: true }]);
  const solves = await account.existing();
  assert.equal(solves.length, 2);
  assert.equal(solves.find(solve => solve.id === 'a').plus2, true);
  assert.equal(solves.find(solve => solve.__cube_legacy_source === 'a').dnf, true);
  assert.equal((await account.transferWarnings()).length, 1);
});

test('a local deletion is not resurrected by the older cloud copy during another send', async () => {
  const account = createAccountSolveStorage('a', { indexedDB: new IDBFactory() });
  await account.initialize([{ id: 'a', time: 12 }], [], '3');
  await account.mutate(() => ({ solves: [] }));
  await account.acknowledgeMany((await account.transferSnapshot()).operations);
  await account.mergeLegacyForTransfer([{ id: 'a', time: 12 }], { a: '3' });
  assert.deepEqual(await account.existing(), []);
  assert.equal((await account.transferSnapshot()).deleted[0].id, 'a');
});

test('a cloud edit after a local deletion is preserved as a conflict copy', async () => {
  const account = createAccountSolveStorage('a', { indexedDB: new IDBFactory() });
  await account.initialize([{ id: 'a', time: 12 }], [], '3');
  await account.mutate(() => ({ solves: [] }));
  await account.mergeLegacyForTransfer([{ id: 'a', time: 14 }], { a: '5' });
  assert.equal((await account.existing()).find(solve => solve.__cube_legacy_source === 'a').time, 14);
  assert.equal((await account.transferSnapshot()).deleted[0].id, 'a');
  assert.equal((await account.transferWarnings()).length, 1);
});

test('legacy deletion followed by recreation does not discard the recreated result', async () => {
  const account = createAccountSolveStorage('a', { indexedDB: new IDBFactory() });
  await account.initialize([{ id: 'a', time: 12 }], [], '0');
  await account.reconcileLegacyDeletions([{ id: 'a', __cube_deleted: true }, { id: 'a', time: 15 }], '2', '0');
  await account.mergeLegacyForTransfer([{ id: 'a', time: 15 }], { a: '2' });
  assert.equal((await account.existing()).find(solve => solve.id === 'a').time, 15);
  assert.equal((await account.transferSnapshot()).deleted.length, 0);
});

test('JSON object key order does not create false conflicts or duplicate results', async () => {
  const account = createAccountSolveStorage('a', { indexedDB: new IDBFactory() });
  await account.initialize([{ id: 'a', time: 12, moves: [{ m: 'R', t: 10 }] }], []);
  await account.mergeLegacyForTransfer([{ moves: [{ t: 10, m: 'R' }], time: 12, id: 'a' }]);
  assert.equal((await account.existing()).length, 1);
  assert.equal((await account.transferWarnings()).length, 0);
  const result = await account.receiveTransfer('same', [{ time: 12, id: 'a', moves: [{ t: 10, m: 'R' }] }], []);
  assert.equal(result.conflicts, 0);
  assert.equal(result.solves.length, 1);
});
