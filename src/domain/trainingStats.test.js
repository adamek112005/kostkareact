import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionStats, trainingStats, distributionStats, averageStages, stageSamples } from './trainingStats.js';
import { createStatisticsCache } from './statisticsCache.js';

test('calendar periods use local midnight, including today and excluding missing dates', () => {
  const now = new Date(2026, 2, 15, 15);
  const rows = [0,1,6,7,29,30,-1].map(offset => ({ time: 12, solvedAt: new Date(2026,2,15-offset).toISOString() }));
  const result = sessionStats([...rows, {time:10}], now);
  assert.deepEqual(result.periods.map(p=>p.attempts), [1,3,5]);
  assert.equal(result.excluded,2);
});

test('histogram boundaries, PB history and penalties use effective times', () => {
  const history = [{time:9},{time:8,plus2:true},{time:10},{time:12},{time:1,dnf:true},{time:15}];
  const data = trainingStats(history);
  const distribution = distributionStats(history,4);
  assert.equal(distribution.count,4);
  assert.equal(distribution.mean,10.25);
  assert.equal(distributionStats(history,5).mean,11.2);
  assert.equal(data.slow,1);
  assert.equal(data.totals.dnf,1);
  assert.equal(data.totals.plus2,1);
  assert.deepEqual(data.records.map(r=>r.number),[6,4,3,1]);
  assert.equal(trainingStats([{time:0},{time:4,dnf:true}]).totals.median,null);
});

test('histogram adapts to different speeds and assigns exact boundaries to the next bin', () => {
  for (const scale of [0.5, 1, 9]) {
    const data = distributionStats([8,9,10,10,10,10,10,10,11,12].map(t => ({time:t*scale})));
    assert.equal(data.deviation,scale);
    assert.deepEqual(data.thresholds,[8*scale,9*scale,10*scale,11*scale,12*scale]);
    assert.deepEqual(data.bins,[0,1,1,6,1,1]);
    assert.deepEqual(data.below,[0,1,2]);
  }
  assert.equal(distributionStats([{time:8,dnf:true}]).count,0);
  assert.equal(distributionStats([{time:8}]).bins,undefined);
  assert.equal(distributionStats([{time:8},{time:8}]).deviation,0);
  assert.deepEqual(distributionStats([{time:8},{time:12}]).thresholds,[6,8,10,12,14]);
});

test('improvement uses two complete non-overlapping windows including DNF attempts', () => {
  const history = Array.from({length:200},(_,i)=>({time:i<100?10:14,dnf:i===5}));
  assert.equal(trainingStats(history.slice(1)).comparison,null);
  const [before,after] = trainingStats(history).comparison;
  assert.equal(before.mean,14);
  assert.equal(after.mean,10);
  assert.equal(after.dnf,1);
});

test('averages exclude skips and slots, AUF joins OLL on PLL skip', () => {
  const steps = ['cross','slot','oll','pll','auf'].map(kind=>({
    kind, done:true, skipped:kind==='pll', time:1000, rec:200, exe:800, turns:2,
  }));
  assert.deepEqual(stageSamples({complete:false,result:{steps}}),[]);
  const rows = averageStages(stageSamples({complete:true,result:{steps}}));
  assert.deepEqual(rows.map(s=>s.time), [1,null,2,null]);
  assert.equal(rows[0].rec,null);
  assert.equal(rows[2].exe,1.6);
  assert.equal(rows[2].rec,.4);
});

test('F2L averages and records use a single combined stage per solve, including XCross', async () => {
  const { dashboardInsights } = await import('./dashboardInsights.js');
  const pair = { kind:'slot', done:true, time:1500, rec:200, exe:1300, turns:6 };
  const skip = { kind:'slot', done:true, skipped:true };
  const samples = steps => stageSamples({ complete:true, result:{ steps } });
  const normal = samples([pair,pair,pair,pair]);
  const extended = samples([skip,pair,pair,pair]);
  assert.equal(normal.length,1);
  assert.deepEqual(averageStages([...normal,...extended])[1],
    {kind:'f2l', count:2, time:5.25, rec:.7, exe:4.55});
  assert.deepEqual(samples([skip,skip,skip,skip]),[]);
  assert.deepEqual(samples([pair,pair,pair]),[]);
  const { personal } = dashboardInsights([{id:'a'},{id:'b'}], [{stages:normal},{stages:extended}]);
  assert.deepEqual(personal.f2l,{id:'b',value:4.5});
});

test('dashboard shares timing analysis and omits manual and DNF results from stage data', async () => {
  const solve = { scramble: "U' R", time: 1.48, ms: 1480, count: 2, moves: "R'@0 U@1500" };
  const cache = createStatisticsCache({indexedDB:null,crypto:null});
  const result = await cache.statistics([solve, {...solve,manual:true}, {...solve,dnf:true}]);
  assert.ok(result.stages.some(s => s.count === 1));
  assert.ok(result.stages.every(s => s.count <= 1));
});
