import test from 'node:test';
import assert from 'node:assert/strict';
import { sortSolveEntries } from './solveList.js';
const solves = [
  { id: 3, time: 10, plus2: true, count: 40, tps: 4 },
  { id: 2, time: 11, manual: true },
  { id: 1, time: 3, dnf: true, count: 50, tps: 5 },
];
const ids = (field, dir) => sortSolveEntries(solves, field, dir).map(x => x.solve.id);
test('index keeps displayed numbering, both directions', () => {
  assert.deepEqual(ids('index', 'desc'), [3, 2, 1]);
  assert.deepEqual(ids('index', 'asc'), [1, 2, 3]);
});
test('time sorting includes penalties and puts DNF last in both directions', () => {
  assert.deepEqual(ids('time', 'asc'), [2, 3, 1]);
  assert.deepEqual(ids('time', 'desc'), [3, 2, 1]);
});
test('move and TPS sorting place unavailable manual values last', () => {
  assert.deepEqual(ids('moves', 'asc'), [3, 1, 2]);
  assert.deepEqual(ids('tps', 'desc'), [1, 3, 2]);
});
