import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { createIndexedSolveStorage } from './indexedSolveStorage.js';
import { encodeSolves, encodeSolve } from './solveCodec.js';
import { NEW_SOLVE_MOVE_FORMAT, prepareNewSolveMoves } from '../domain/newSolveMoves.js';
import { buildReconstruction } from '../domain/reconstruction.js';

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
  await new Promise((resolve, reject) => { const tx = rawDb.transaction('history', 'readwrite'); tx.objectStore('history').put(encodeSolves(original), 'solves'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  rawDb.close();
  const store = createIndexedSolveStorage({ indexedDB, name, storage: { getItem: () => null } });
  assert.deepEqual(await store.read(), original);
  const db = await new Promise((resolve, reject) => { const request = indexedDB.open(name, 3); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const keys = await new Promise((resolve, reject) => { const request = db.transaction('history', 'readonly').objectStore('history').get('solve_record_keys_v2'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const saved = await new Promise((resolve, reject) => { const request = db.transaction('solve_records', 'readonly').objectStore('solve_records').get(['guest', keys[0]]); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  assert.ok(saved.moves.__cubert_compact_moves_v1 || saved.moves.__cubert_compact_moves_v2);
  assert.ok(JSON.stringify(saved).length < JSON.stringify(original[0]).length);
  assert.deepEqual(await store.read(), original);
  db.close();
});

test('duplicate and missing IDs survive migration and keep their original order', async () => {
  const indexedDB = new IDBFactory(), name = 'duplicate-history';
  const original = [{ id: 1, time: 12, moves: [{ m: 'R', t: 1.125 }] }, { id: 1, time: 13 }, { time: 14 }, { time: 15 }];
  const seed = await new Promise((resolve, reject) => { const request = indexedDB.open(name, 1); request.onupgradeneeded = () => request.result.createObjectStore('history'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  await new Promise((resolve, reject) => { const tx = seed.transaction('history', 'readwrite'); tx.objectStore('history').put(original, 'solves'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  seed.close();
  const store = createIndexedSolveStorage({ indexedDB, name, storage: { getItem: () => null } });
  assert.deepEqual(await store.read(), original);
  await store.mutate(solves => ({ solves: [...solves].reverse() }));
  assert.deepEqual(await store.read(), [...original].reverse());
});

test('a failed migration rolls back records and leaves the original history available', async () => {
  const indexedDB = new IDBFactory(), name = 'failed-migration';
  const original = [{ id: 1, time: 12 }, { id: 2, time: 13 }];
  const seed = await new Promise((resolve, reject) => { const request = indexedDB.open(name, 1); request.onupgradeneeded = () => request.result.createObjectStore('history'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  await new Promise((resolve, reject) => { const tx = seed.transaction('history', 'readwrite'); tx.objectStore('history').put(original, 'solves'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  seed.close();
  const store = createIndexedSolveStorage({ indexedDB, name, storage: { getItem: () => null } });
  const put = IDBObjectStore.prototype.put;
  let writes = 0;
  try {
    IDBObjectStore.prototype.put = function (...args) { if (this.name === 'solve_records' && ++writes === 2) throw new Error('simulated storage failure'); return put.apply(this, args); };
    await assert.rejects(store.read(), /simulated storage failure/);
  } finally { IDBObjectStore.prototype.put = put; }
  const db = await new Promise((resolve, reject) => { const request = indexedDB.open(name, 3); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const old = await new Promise((resolve, reject) => { const request = db.transaction('history').objectStore('history').get('solves'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const count = await new Promise((resolve, reject) => { const request = db.transaction('solve_records').objectStore('solve_records').count(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  assert.deepEqual(old, original);
  assert.equal(count, 0);
  db.close();
  assert.deepEqual(await store.read(), original);
});

test('new compact results coexist with old clock data and retain replay after reopening', async () => {
  const indexedDB = new IDBFactory(), name = 'mixed-history';
  const old = { id: 'old', time: 1.5, scramble: "U' R", moves: [{ m: "R'", t: 0, localTimestamp: 12.125, cubeTimestamp: 200 }, { m: 'U', t: 1500, localTimestamp: 1512.125, cubeTimestamp: 1700 }], reconstructionEdits: { version: 1, source: 'keep', stages: { cross: "R' U" } } };
  const recent = { id: 'new', time: 1.5, scramble: "U' R", moveFormat: NEW_SOLVE_MOVE_FORMAT, moves: prepareNewSolveMoves(old.moves), cases: { o: [22, 400, 6] } };
  const store = createIndexedSolveStorage({ indexedDB, name, storage: { getItem: () => null } });
  await store.mutate(() => ({ solves: [recent, old] }));
  const reopened = createIndexedSolveStorage({ indexedDB, name, storage: { getItem: () => null } });
  const restored = await reopened.read();
  assert.deepEqual(restored, [recent, old]);
  assert.deepEqual(buildReconstruction(restored[0]), buildReconstruction(recent));
  assert.deepEqual(buildReconstruction(restored[1]), buildReconstruction(old));
});

test('existing timed-pair records are recompressed without changing old raw-clock records', async () => {
  const indexedDB = new IDBFactory(), name = 'binary-upgrade';
  const timed = { id: 'modern', time: 12, ms: 12000, scramble: 'R U', moveFormat: NEW_SOLVE_MOVE_FORMAT, moves: Array.from({ length: 60 }, (_, i) => ({ m: i % 2 ? 'R' : 'U', t: i * 143, ...(i === 3 ? { approximate: true } : {}) })) };
  const legacy = { id: 'old', time: 10, moves: [{ m: 'R', t: 0, localTimestamp: 12.125, cubeTimestamp: 200 }, { m: 'U', t: 1500, localTimestamp: 1512.125, cubeTimestamp: 1700 }] };
  const seed = await new Promise((resolve, reject) => { const request = indexedDB.open(name, 2); request.onupgradeneeded = () => { request.result.createObjectStore('history'); request.result.createObjectStore('solve_records'); }; request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  await new Promise((resolve, reject) => { const tx = seed.transaction(['history', 'solve_records'], 'readwrite'); tx.objectStore('history').put(['modern', 'old'], 'solve_record_keys_v2'); tx.objectStore('solve_records').put(encodeSolve(timed), ['guest', 'modern']); tx.objectStore('solve_records').put(encodeSolve(legacy), ['guest', 'old']); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  seed.close();
  const store = createIndexedSolveStorage({ indexedDB, name, storage: { getItem: () => null } });
  assert.deepEqual(await store.read(), [timed, legacy]);
  const db = await new Promise((resolve, reject) => { const request = indexedDB.open(name, 3); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const read = key => new Promise((resolve, reject) => { const request = db.transaction('solve_records').objectStore('solve_records').get(['guest', key]); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  assert.ok((await read('modern')).moves.__cubert_binary_moves_v1);
  assert.deepEqual(await read('old'), encodeSolve(legacy));
  assert.deepEqual(await store.read(), [timed, legacy]);
  await assert.rejects(new Promise((resolve, reject) => { const request = indexedDB.open(name, 2); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }), error => error.name === 'VersionError');
  db.close();
});

test('if recompression fails, existing records remain readable and are not changed', async () => {
  const indexedDB = new IDBFactory(), name = 'failed-binary-upgrade';
  const timed = { id: 'modern', time: 12, moveFormat: NEW_SOLVE_MOVE_FORMAT, moves: Array.from({ length: 60 }, (_, i) => ({ m: 'R', t: i * 100 })) };
  const old = encodeSolve(timed);
  const seed = await new Promise((resolve, reject) => { const request = indexedDB.open(name, 2); request.onupgradeneeded = () => { request.result.createObjectStore('history'); request.result.createObjectStore('solve_records'); }; request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  await new Promise((resolve, reject) => { const tx = seed.transaction(['history', 'solve_records'], 'readwrite'); tx.objectStore('history').put(['modern'], 'solve_record_keys_v2'); tx.objectStore('solve_records').put(old, ['guest', 'modern']); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  seed.close();
  const store = createIndexedSolveStorage({ indexedDB, name, storage: { getItem: () => null } });
  const put = IDBObjectStore.prototype.put;
  try {
    IDBObjectStore.prototype.put = function (...args) { if (this.name === 'solve_records') throw new Error('simulated storage failure'); return put.apply(this, args); };
    assert.deepEqual(await store.read(), [timed]);
  } finally { IDBObjectStore.prototype.put = put; }
  const db = await new Promise((resolve, reject) => { const request = indexedDB.open(name, 3); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const saved = await new Promise((resolve, reject) => { const request = db.transaction('solve_records').objectStore('solve_records').get(['guest', 'modern']); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  assert.deepEqual(saved, old);
  assert.deepEqual(await store.read(), [timed]);
  db.close();
});
