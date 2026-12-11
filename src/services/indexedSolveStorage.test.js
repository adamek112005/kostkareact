import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { createIndexedSolveStorage } from './indexedSolveStorage.js';

test('migrates existing results without deleting or changing the old copy', async () => {
  const old = JSON.stringify([{ id: 1, time: 12, moves: [{ m: 'R', t: 0 }] }]);
  const storage = { getItem: () => old };
  const db = createIndexedSolveStorage({ indexedDB: new IDBFactory(), storage });
  assert.deepEqual(await db.read(), JSON.parse(old));
  await db.mutate(solves => ({ solves: [{ id: 2, time: 9 }, ...solves] }));
  assert.equal((await db.read()).length, 2);
  assert.equal(storage.getItem(), old);
});

test('concurrent updates are serialized and a failed update is rolled back', async () => {
  const db = createIndexedSolveStorage({ indexedDB: new IDBFactory(), storage: { getItem: () => null } });
  await Promise.all(Array.from({ length: 10 }, (_, id) => db.mutate(solves => ({ solves: [...solves, { id }] }))));
  assert.equal((await db.read()).length, 10);
  await assert.rejects(db.mutate(() => { throw new Error('failed'); }), /failed/);
  assert.equal((await db.read()).length, 10);
});

test('invalid legacy history is not overwritten', async () => {
  const storage = { getItem: () => '{broken' };
  const db = createIndexedSolveStorage({ indexedDB: new IDBFactory(), storage });
  await assert.rejects(db.read());
  await assert.rejects(db.read());
  assert.equal(storage.getItem(), '{broken');
});

test('local history can only be automatically imported into the first account', async () => {
  const db = createIndexedSolveStorage({ indexedDB: new IDBFactory(), storage: { getItem: () => null } });
  assert.equal(await db.claimAccount('first'), true);
  assert.equal(await db.claimAccount('first'), true);
  assert.equal(await db.claimAccount('other'), false);
});
