import test from 'node:test';
import assert from 'node:assert/strict';
import { collectMastery, countMatches, levelFor, levelTotals } from './mastery.js';
import { prepareUsageStages, algorithmKey, countUsage } from './algorithmUsage.js';
import { libraryCases } from './libraryCases.js';

function fromTurns(text, times) {
  const turns = text.split(' ');
  const scramble = turns.slice().reverse().map(m => m.endsWith('2') ? m : m.endsWith("'") ? m.slice(0, -1) : m + "'").join(' ');
  return { scramble, moves: turns.map((m,i) => ({ m, t: times(i) })) };
}

test('OLL 2 counts F prime + Fw, S and sensor equivalents once per solve', () => {
  const counts = {};
  const item = libraryCases.OLL.find(c => c.id === 2);
  for (const [index, alg] of [
    "F R U R' U' F' f R U R' U' f'",
    "F R U R' U' S R U R' U' Fw'",
    "F R U R' U' F' B U L U' L' B'",
    "F R U R' U' B F' U L U' L' B'",
  ].entries()) {
    const solve = fromTurns(alg, i => i === 6 ? 501 : i * 100);
    const stages = prepareUsageStages(solve);
    assert.equal(countUsage(stages, 'OLL', item)[0], 1, alg);
    countMatches(counts, stages);
    assert.deepEqual(counts, { OLL2: index + 1 });
  }
});

test('PLL H credits sensor pairs and split double slices but rejects unreliable pairing', () => {
  const counts = {};
  for (const pair of ['R2 L2', "R L' R L'", "R R L' L'"]) {
    const n = pair.split(' ').length + 1;
    const solve = fromTurns([pair,'D',pair,'U2',pair,'D',pair].join(' '), i => Math.floor(i/n)*100 + i%n);
    countMatches(counts, prepareUsageStages(solve));
    countMatches(counts, prepareUsageStages({ ...solve, timingApproximate: true }));
  }
  assert.deepEqual(counts, { PLLH: 3 });
});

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
