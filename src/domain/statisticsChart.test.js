import test from 'node:test';
import assert from 'node:assert/strict';
import { chartEntries, chartGeometry, zoomChartView } from './statisticsChart.js';

const solve = (time, extra = {}) => ({ time, ...extra });

test('progress filters before averaging and keeps original solve numbers', () => {
  const rows = [solve(15),solve(50,{manual:true}),solve(14),solve(13),solve(12),solve(11),solve(10)];
  assert.deepEqual(chartEntries(rows, 2, 'ao5', 'cube').map(e => [e.number,e.time]), [[5,12],[7,13]]);
  assert.deepEqual(chartEntries(rows, 'all', 'single', 'manual').map(e => e.number), [6]);
});

test('single results keep numbering, penalties and unavailable data', () => {
  const entries = chartEntries([solve(10, { plus2: true }), solve(9, { dnf: true }), solve(null), solve(8)], 3);
  assert.deepEqual(entries.map(({ number, time, status }) => [number, time, status]), [[2, null, 'unavailable'], [3, null, 'dnf'], [4, 12, 'valid']]);
});

test('averages include preceding history outside the displayed range', () => {
  const entries = chartEntries([solve(15), solve(14), solve(13), solve(12), solve(11), solve(10)], 2, 'ao5');
  assert.deepEqual(entries.map(entry => [entry.number, entry.time]), [[5, 12], [6, 13]]);
});

test('average trims a single DNF and handles penalties, too many DNFs and missing data', () => {
  const oneDnf = [solve(10), solve(11, { plus2: true }), solve(12), solve(13), solve(14, { dnf: true })];
  assert.equal(chartEntries(oneDnf, 'all', 'ao5').at(-1).time, (12 + 13 + 13) / 3);
  assert.equal(chartEntries([solve(10, { dnf: true }), ...oneDnf.slice(1)], 'all', 'ao5').at(-1).status, 'dnf');
  assert.equal(chartEntries([solve(null), ...oneDnf.slice(1)], 'all', 'ao5').at(-1).status, 'unavailable');
  assert.equal(chartEntries(oneDnf.slice(0, 4), 'all', 'ao5').at(-1).status, 'unavailable');
});

test('geometry handles empty values and long histories without spreading arrays', () => {
  assert.equal(chartGeometry(chartEntries([solve(1, { dnf: true })], 'all')).segments.length, 0);
  const entries = Array.from({ length: 150000 }, (_, i) => ({ number: i, time: i + 1, status: 'valid' }));
  assert.equal(chartGeometry(entries).points.length, entries.length);
});

test('zoom anchors the chart at the chosen position and respects bounds', () => {
  const left = zoomChartView(100, 1, 1, 2, 0);
  const right = zoomChartView(100, 1, 1, 2, 1);
  assert.deepEqual(left, { zoom: 2, offset: 0 });
  assert.deepEqual(right, { zoom: 2, offset: 1 });
  assert.deepEqual(zoomChartView(100, 2, .5, .01, .5), { zoom: 1, offset: 1 });
  assert.equal(zoomChartView(100, 1, 1, 1000, .5).zoom, 50);
  assert.deepEqual(zoomChartView(1, 1, 1, 2, .5), { zoom: 1, offset: 1 });
});
