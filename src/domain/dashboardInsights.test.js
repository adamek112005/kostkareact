import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardInsights } from './dashboardInsights.js';
import { summarizeSolves, trimmedMean } from './statistics.js';

test('coverage includes older cases but practice and records require reliable timing', () => {
  const valid = {id:1,count:50,cases:{o:[22],p:['T']}};
  const result = {tps:5,fluency:90,stages:[{kind:'oll',caseId:22,time:2000,rec:500}]};
  const data = dashboardInsights([valid,{...valid,id:2,timingApproximate:true},{...valid,dnf:true},{manual:true}],
    [result,{...result,tps:10},result,result]);
  assert.deepEqual(data.cases,[{set:'OLL',id:'22',count:1,time:2000,rec:500},{set:'PLL',id:'T',count:0,time:0,rec:0}]);
  assert.deepEqual(data.personal.oll,{id:1,value:2});
  assert.equal(data.personal.TPS.value,5);
});

test('best average windows correspond to displayed results including penalties', () => {
  const solves = Array.from({length:220},(_,i)=>({time:i<105?18:12,plus2:i%3===0,dnf:i%47===0}));
  const stats = summarizeSolves(solves);
  for (const n of [5,12,50,100]) {
    const start = stats.bestStarts[n];
    assert.ok(start >= 100);
    assert.equal(trimmedMean(solves.slice(start,start+n),n),stats['bestAo'+n]);
  }
});
