import test from 'node:test';
import assert from 'node:assert/strict';
import { collectMastery, countMatches, levelFor, levelTotals } from './mastery.js';
import { prepareUsageStages, algorithmKey } from './algorithmUsage.js';

test('level thresholds and a single credit per completed case', () => {
  const counts = {};
  const stage = { set:'OLL', caseId:27, key:algorithmKey("R U R' U R U2 R'", 'OLL') };
  countMatches(counts, [{...stage, key:'unlisted'}]);
  assert.equal(levelFor(counts.OLL27), 'Unknown');
  for (let i=1;i<=5;i++) {
    countMatches(counts, [stage,stage]);
    assert.equal(counts.OLL27, i);
    assert.equal(levelFor(i), i < 5 ? 'Learning' : 'Learned');
  }
  assert.deepEqual(levelTotals('OLL',counts), {Learned:1,Learning:0,Unknown:56});
  assert.equal(levelTotals('PLL',counts).Unknown,21);
});

test('coverage excludes manual, DNF, incomplete and case-only records', async () => {
  const s = {scramble:"R U2 R' U' R U' R'",moves:"R U R' U R U U R'"};
  const rows = [s,{...s,dnf:true},{...s,manual:true},{...s,moves:"R U"},{cases:{o:[27]}}];
  const cache = {readDerived:async()=>({hit:false}),usageStages:prepareUsageStages,writeDerived:()=>{}};
  assert.deepEqual(await collectMastery(rows,cache), {OLL27:1});
});
