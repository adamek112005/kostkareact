import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { createAccountSolveStorage } from './accountSolveStorage.js';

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
