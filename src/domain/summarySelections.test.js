import test from 'node:test';
import assert from 'node:assert/strict';
import { getSummarySelections } from './summarySelections.js';

test('best includes penalties and ignores DNF results', () => {
  const summaries = getSummarySelections([{ time: 8, dnf: true }, { time: 9, plus2: true }, { time: 10 }]);
  assert.equal(summaries.Best.value, '10.00');
  assert.equal(summaries.Best.items[0].index, 2);
  assert.equal(summaries.ao5.value, '—');
  assert.equal(summaries.ao5.needed, 2);
});

test('average identifies the excluded best and worst results including DNF', () => {
  const solves = [{ time: 10 }, { time: 12 }, { time: 11, plus2: true }, { time: 14 }, { time: 1, dnf: true }];
  const result = getSummarySelections(solves).ao5;
  assert.equal(result.value, '13.00');
  assert.deepEqual(result.items.filter(item => item.excluded).map(item => item.index), [0, 4]);
  assert.equal(result.needed, 0);
});

test('ao50 excludes the same number of solves as the existing average calculation', () => {
  const solves = Array.from({ length: 50 }, (_, index) => ({ time: index + 1 }));
  const result = getSummarySelections(solves).ao50;
  assert.equal(result.value, '25.50');
  assert.deepEqual(result.items.filter(item => item.excluded).map(item => item.index), [0, 1, 2, 47, 48, 49]);
});
