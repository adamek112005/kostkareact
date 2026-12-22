import test from 'node:test';
import assert from 'node:assert/strict';
import { getSummarySelections, withPendingSolve } from './summarySelections.js';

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

test('a pending solve updates the overview immediately without duplicating a saved result', () => {
  const saved = [{ id:'old', time:10 }, { id:'older', time:12 }];
  const pending = { id:'new', time:8 };
  const visible = withPendingSolve(saved, pending);
  assert.equal(getSummarySelections(visible).Best.value, '8.00');
  assert.equal(getSummarySelections(withPendingSolve(saved, { ...pending, plus2:true })).Best.value, '10.00');
  assert.deepEqual(saved.map(item => item.id), ['old', 'older']);
  const persisted = [pending, ...saved];
  assert.equal(withPendingSolve(persisted, pending), persisted);
  assert.equal(withPendingSolve(saved, null), saved);
});

test('average labels follow effective times, ties and the DNF cutoff', () => {
  const values = [{ time:10, plus2:true }, { time:11 }, { time:11 }, { time:9, dnf:true }, { time:8, dnf:true }];
  const summary = getSummarySelections(values).ao5;
  assert.equal(summary.value,'DNF');
  assert.deepEqual(summary.items.map(i => i.reason), [undefined,'Fastest',undefined,undefined,'Slowest']);
  for (const size of [5,12,50,100]) {
    const { items } = getSummarySelections(Array.from({ length:size }, () => ({ time:10 })))['ao'+size];
    for (const reason of ['Fastest','Slowest']) {
      assert.equal(items.filter(i => i.reason === reason).length, Math.ceil(size * .05));
    }
  }
});
