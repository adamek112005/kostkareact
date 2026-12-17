import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeSolves, trimmedMean } from './statistics.js';

test('missing move metrics are not included as zero in the averages', () => {
  const stats = summarizeSolves([{ time: 10, count: 50, tps: 5 }, { time: 12, moves: '' }, { time: 13, manual: true, count: 2, tps: 1 }]);
  assert.equal(stats.moves, '50.0');
  assert.equal(stats.tps, '5.00');
  assert.equal(summarizeSolves([{ time: 10, moves: '' }]).tps, '—');
});

test('incremental best averages match the original trimmed-window calculation', () => {
  const solves = Array.from({ length: 220 }, (_, index) => ({ time: 7 + (index * 37 % 230) / 10, dnf: index % 23 === 0, plus2: index % 17 === 0 }));
  const result = summarizeSolves(solves);
  for (const n of [5, 12, 50, 100]) {
    const values = Array.from({ length: solves.length - n + 1 }, (_, index) => trimmedMean(solves.slice(index, index + n), n)).filter(value => value !== 'DNF' && value !== '—').map(Number);
    assert.equal(result[`bestAo${n}`], Math.min(...values).toFixed(2));
  }
});
