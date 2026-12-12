import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { IDBFactory } from 'fake-indexeddb';
import { createStatisticsCache } from './statisticsCache.js';

test('persists summaries and per-solve fluency, and recalculates changed data', async () => {
  const indexedDB = new IDBFactory();
  let summaries = 0, fluencies = 0;
  const options = { indexedDB, crypto: webcrypto, computeStatistics: solves => { summaries++; return { count: solves.length }; }, computeFluency: solve => { fluencies++; return solve.fluency; } };
  const a = { id: 'a', time: 12, fluency: 70 }, b = { id: 'b', time: 15, fluency: 90 };
  const first = createStatisticsCache(options);
  assert.deepEqual(await first.statistics([a, b]), { stats: { count: 2 }, averageFluency: '80.0%' });
  assert.deepEqual([summaries, fluencies], [1, 2]);
  const reopened = createStatisticsCache(options);
  assert.equal((await reopened.statistics([a, b])).averageFluency, '80.0%');
  assert.deepEqual([summaries, fluencies], [1, 2]);
  assert.equal((await reopened.statistics([{ ...a, fluency: 60 }, b])).averageFluency, '75.0%');
  assert.deepEqual([summaries, fluencies], [2, 3]);
  assert.equal((await reopened.statistics([{ ...a, fluency: 60, dnf: true }, b])).averageFluency, '90.0%');
  assert.deepEqual([summaries, fluencies], [3, 3]);
  assert.equal((await reopened.statistics([b])).stats.count, 1);
  assert.deepEqual([summaries, fluencies], [4, 3]);
});

test('persists stage analysis and invalidates on move or penalty changes', async () => {
  const indexedDB = new IDBFactory();
  let analyses = 0;
  const options = { indexedDB, crypto: webcrypto, computeUsage: solve => { analyses++; return solve.dnf ? null : [{ moves: solve.moves }]; } };
  const solve = { id: 'a', scramble: 'R', moves: [{ m: "R'", t: 10 }] };
  assert.deepEqual(await createStatisticsCache(options).usageStages(solve), [{ moves: solve.moves }]);
  const reopened = createStatisticsCache(options);
  assert.deepEqual(await reopened.usageStages(solve), [{ moves: solve.moves }]);
  assert.equal(analyses, 1);
  assert.equal(await reopened.usageStages({ ...solve, dnf: true }), null);
  assert.equal(analyses, 2);
  await reopened.usageStages({ ...solve, moves: [{ m: "R'", t: 11 }] });
  assert.equal(analyses, 3);
});

test('statistics still work when persistent storage or hashing is unavailable', async () => {
  const cache = createStatisticsCache({ indexedDB: null, crypto: null });
  const result = await cache.statistics([{ id: 1, time: 10, manual: true }]);
  assert.equal(result.stats.best, '10.00');
  assert.equal(result.averageFluency, '—');
});

test('derived counters survive reload and are invalidated by changed inputs', async () => {
  const options = { indexedDB: new IDBFactory(), crypto: webcrypto };
  const first = createStatisticsCache(options);
  const data = [[{ id: 1, moves: [{ m: 'R', t: 10 }] }], { id: 'case-1' }];
  assert.equal((await first.readDerived('case-count', data)).hit, false);
  await first.writeDerived('case-count', data, [2, 1]);
  const reopened = createStatisticsCache(options);
  assert.deepEqual(await reopened.readDerived('case-count', data), { hit: true, value: [2, 1] });
  assert.equal((await reopened.readDerived('case-count', [[{ ...data[0][0], dnf: true }], data[1]])).hit, false);
  assert.equal((await reopened.readDerived('case-count', [[], data[1]])).hit, false);
  assert.equal((await reopened.readDerived('case-count', [data[0], { id: 'case-2' }])).hit, false);
});
