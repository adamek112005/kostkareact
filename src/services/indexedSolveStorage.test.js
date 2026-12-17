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

test('a failed IndexedDB write leaves the previous history intact', async () => {
  const db = createIndexedSolveStorage({ indexedDB: new IDBFactory(), storage: { getItem: () => null } });
  const original = [{ id: 1, time: 12.34, moves: [{ m: 'R', t: 1 }, { m: 'U', t: 2 }] }];
  await db.mutate(() => ({ solves: original }));
  await assert.rejects(db.mutate(solves => ({ solves: [...solves, { id: 2, unsupported: () => {} }] })));
  assert.deepEqual(await db.read(), original);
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

test('existing IndexedDB data is compacted atomically and remains exactly readable', async () => {
  const indexedDB = new IDBFactory(), name = 'legacy', moves = Array.from({ length: 60 }, (_, i) => ({ m: i % 2 ? 'R' : "U'", t: i * 143.5, localTimestamp: 123000.125 + i, cubeTimestamp: 56000 + i, ...(i === 3 ? { approximate: true } : {}) }));
  const original = [{ id: 'legacy-id', time: 12.34, moves, reconstructionEdits: { version: 1, source: 'keep', stages: { cross: 'R U' } } }];
  const rawDb = await new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('history');
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  });
  await new Promise((resolve, reject) => { const tx = rawDb.transaction('history', 'readwrite'); tx.objectStore('history').put(original, 'solves'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  rawDb.close();
  const store = createIndexedSolveStorage({ indexedDB, name, storage: { getItem: () => null } });
  assert.deepEqual(await store.read(), original);
  const db = await new Promise((resolve, reject) => { const request = indexedDB.open(name, 1); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const saved = await new Promise((resolve, reject) => { const request = db.transaction('history', 'readonly').objectStore('history').get('solves'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  assert.ok(saved[0].moves.__cubert_compact_moves_v1 || saved[0].moves.__cubert_compact_moves_v2);
  assert.ok(JSON.stringify(saved).length < JSON.stringify(original).length);
  assert.deepEqual(await store.read(), original);
  db.close();
});
