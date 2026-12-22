import test from 'node:test';
import assert from 'node:assert/strict';
import { addSample, stages, longestPause } from './solveComparison.js';

test('comparison includes +2 once and ignores DNF and missing times', () => {
  const stats = {};
  for (const solve of [{ manual:true, time:10, plus2:true }, { time:14 }, { time:8, dnf:true }, {}]) addSample(stats, solve);
  assert.deepEqual(stats, { total: { mean:13000, count:2, best:12000, rec:0 } });
});

test('full F2L spans all four pairs including skipped slots and excludes AUF', () => {
  const slots = [0,1,2,3].map(i => ({ kind:'slot', done:true, skipped:i===0, time:i*100, rec:0, exe:i*100, turns:i, moveStart:1+i, moveEnd:2+i }));
  const result = stages({steps:[{kind:'cross'}, ...slots, {kind:'oll'}, {kind:'pll'}, {kind:'auf'}]});
  assert.equal(result.length,8);
  assert.equal(result[1].moveStart,1);
  assert.equal(result[1].moveEnd,5);
  assert.equal(result[1].time,600);
});

test('longest interval includes recognition, uses the normalized clock and stops at stage end', () => {
  const analysis = {moves:[50,250,300,900].map(t=>({t})),scale:1.1};
  assert.equal(Math.round(longestPause(analysis,{moveStart:1,moveEnd:3})),220);
  assert.equal(longestPause(analysis,{moveStart:1,moveEnd:1}),null);
});
