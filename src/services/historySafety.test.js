import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { createIndexedSolveStorage } from './indexedSolveStorage.js';
import { createAccountSolveStorage } from './accountSolveStorage.js';
import { uniqueIds, changeOne } from './historySafety.js';
import { exportBackup } from '../domain/backup.js';
import { buildReconstruction } from '../domain/reconstruction.js';

const row = id => ({ id, time: 1.23, ms: 1234, scramble: "U' R", moves: [
  { m: "R'", t: 0, localTimestamp: 123.25, cubeTimestamp: 111 },
  { m: 'U', t: 1234, localTimestamp: 1357.25, cubeTimestamp: 1345 }
], reconstructionEdits: { version: 1, source: 'original', stages: { cross: "R' U" } } });

test('ID repair leaves the old source, times, sessions and replays unchanged across restart', async () => {
  const input = [row(0), { ...row(0), sessionId: 'side' }, row('0'), row(null)];
  const opts = { indexedDB: new IDBFactory(), storage: { getItem: () => JSON.stringify(input) } };
  const db = createIndexedSolveStorage(opts);
  assert.throws(() => changeOne(input, { type: 'remove', id: 0 }), /Ambiguous/);
  const repaired = (await db.mutate(items => ({ solves: uniqueIds(items) }))).solves;
  assert.equal(new Set(repaired.map(s => String(s.id))).size, 4);
  assert.equal(repaired[1].legacyId, 0);
  assert.deepEqual(repaired.map(buildReconstruction), input.map(buildReconstruction));
  assert.deepEqual(await createIndexedSolveStorage(opts).read(), repaired);
  await db.change({ type: 'update', id: 0, change: { plus2: true } });
  await db.change({ type: 'remove', id: 0 });
  assert.deepEqual(await db.read(), repaired.slice(1));
  assert.deepEqual(JSON.parse(opts.storage.getItem()), input);
});

for (const account of [false, true]) {
  const title = account ? 'local account' : 'guest';
  test(title + ' serializes writes across tabs, retries idempotently and avoids scanning records', async () => {
    const indexedDB = new IDBFactory();
    const create = () => account ? createAccountSolveStorage('user', { indexedDB }) : createIndexedSolveStorage({ indexedDB, storage: null });
    const read = db => account ? db.existing() : db.read();
    const a = create(), b = create();
    if (account) await a.initialize([], []);
    await a.mutate(() => ({ solves: Array.from({ length: 60 }, (_, i) => row(i)) }));
    await read(b);
    const add = id => ({ type: 'add', id, solve: row(id) });
    const get = IDBObjectStore.prototype.get;
    let reads = 0;
    try {
      IDBObjectStore.prototype.get = function(...args) {
        if (this.name === 'solve_records') reads++;
        return get.apply(this, args);
      };
      await a.change(add(61));
      await a.change(add(61));
      await a.change({ type: 'update', id: 2, change: { plus2: true } });
      await a.change({ type: 'remove', id: 3 });
      assert.equal(reads, 0);
    } finally { IDBObjectStore.prototype.get = get; }
    await Promise.all([a.change(add(62)), b.change(add(63))]);
    const result = await read(create());
    assert.equal(result.length, 62);
    assert.equal(result.filter(s => s.id === 61).length, 1);
    assert.equal(result.find(s => s.id === 2).plus2, true);
    assert.ok(result.some(s => s.id === 62) && result.some(s => s.id === 63));
    await assert.rejects(a.change({ type: 'add', id: 2, solve: row(2) }), /another result/);
  });
}

test('recovery requires matching backup and never replaces an unreadable index with empty history', async () => {
  const indexedDB = new IDBFactory(), name = 'broken';
  const db = createIndexedSolveStorage({ indexedDB, name, storage: null });
  await db.mutate(() => ({ solves: [row(1), row(2)] }));
  const raw = await new Promise(resolve => {
    const request = indexedDB.open(name);
    request.onsuccess = () => resolve(request.result);
  });
  const tx = raw.transaction(['history','solve_records'], 'readwrite');
  const index = tx.objectStore('history').get('solve_record_keys_v2');
  index.onsuccess = () => tx.objectStore('solve_records').delete(['guest', index.result[1]]);
  await new Promise(resolve => { tx.oncomplete = resolve; });
  await assert.rejects(db.read(), /missing/);
  const { recovery, solves } = await db.recover();
  assert.deepEqual(solves, [row(1)]);
  assert.equal(recovery.missing.length, 1);
  const backup = rows => JSON.stringify({ ...JSON.parse(exportBackup(rows)), recovery });
  await assert.rejects(db.recover(backup([row(3)])), /matching/);
  await assert.rejects(db.read(), /missing/);
  await db.recover(backup(solves));
  assert.deepEqual(await db.read(), solves);
  raw.close();
});
