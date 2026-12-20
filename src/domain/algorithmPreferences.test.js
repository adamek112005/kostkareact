import test from 'node:test';
import assert from 'node:assert/strict';
import { algorithmKey, createUsageMatcher, prepareUsageStages } from './algorithmUsage.js';
import { catalogInterpretations, matchRecordedAlgorithm } from './reconstructionCatalog.js';
import { remapMoveByRotations } from './reconstructionOrientation.js';
import { libraryCases } from './libraryCases.js';
import { browseCases } from './libraryBrowser.js';
import { preferenceKey, manualLevel, normalizePreferences } from './algorithmPreferences.js';
import { normalizePersonalization, statisticsAppearance } from './personalization.js';
import { caseLevelKey } from './algorithmPreferences.js';
import { recheckCase, collectMastery } from './mastery.js';
import { withDetectedVariants } from './algorithmPreferences.js';
import { createStatisticsCache } from './statisticsCache.js';
import { webcrypto } from 'node:crypto';
import { exportBackup, parseBackup } from './backup.js';

const item = libraryCases.OLL[1];
const key = index => preferenceKey('OLL', 2, item.algs[index]);
const prefs = { [key(0)]: { level: 'Learning', used: true }, [key(4)]: { level: 'Unknown', used: false } };

test('auto-select only repeated, unambiguous variants and respect manual overrides', async () => {
  const cache = {readDerived: async () => ({hit:false}), writeDerived:()=>{}, usageStages:prepareUsageStages};
  const solves = [1,2,3].map(id => ({id, scramble:"R2 B2 R F R' B2 R F' R",moves:"R' F R' B2 R F' R' B2 R2"}));
  const algorithms = libraryCases.PLL.find(item => item.id === 'Aa').algs;
  const aa = preferenceKey('PLL','Aa',algorithms[0]);
  const alternative = preferenceKey('PLL','Aa',algorithms[1]);
  assert.equal((await collectMastery(solves.slice(0,2),cache)).autoUsed, undefined);
  const { autoUsed } = await collectMastery(solves,cache);
  assert.deepEqual(autoUsed,[aa]);
  const effective = withDetectedVariants({},autoUsed);
  assert.equal(effective[aa].used,true);
  assert.deepEqual(normalizePreferences(effective),{});
  const manual = normalizePreferences({[aa]:{used:false,excluded:true}});
  assert.equal(withDetectedVariants(manual,autoUsed)[aa].used,false);
  assert.equal(withDetectedVariants({[alternative]:{used:true}},autoUsed)[aa],undefined);
  const ambiguous = {...cache,usageStages:s=>prepareUsageStages(s).map(stage=>
    s.id === 3 ? {...stage,matches:[stage.key,'another']} : stage)};
  assert.equal((await collectMastery(solves,ambiguous)).autoUsed,undefined);
});

test('one manual case level overrides legacy variant levels without losing selections', () => {
  const id = caseLevelKey('OLL', 2);
  for (const level of ['Learned','Unknown','Automatic']) {
    const updated = normalizePreferences({...prefs, [id]:{level}});
    assert.equal(manualLevel(updated, 'OLL', item), level === 'Automatic' ? undefined : level);
    assert.deepEqual(updated[key(0)], prefs[key(0)]);
    assert.deepEqual(normalizePreferences(JSON.parse(exportBackup([],updated)).algorithmPreferences), updated);
  }
});

test('recheck bypasses stale usage and only processes relevant cube solves, including legacy records', async () => {
  const solve = { id:'a', scramble:"R U2 R' U' R U' R'", moves:"R U R' U R U U R'", cases:{o:[27]} };
  const calls = [];
  const cache = createStatisticsCache({ indexedDB:null, crypto:webcrypto, computeUsage:s => {
    calls.push(s.id);
    return calls.length === 1 ? [] : prepareUsageStages(s);
  }});
  await cache.usageStages(solve);
  const rows = [solve, {...solve,id:'b',cases:null}, {...solve,id:'c',cases:{o:[2]}}, {...solve,id:'d',dnf:true}, {...solve,id:'e',manual:true}];
  assert.deepEqual(await recheckCase(rows,'OLL',27,cache), { checked:2,matched:2,failed:0 });
  assert.ok((await cache.usageStages(solve))[0].matches.length);
  assert.deepEqual(calls.sort(), ['a','a','b']);
  assert.equal(await recheckCase(rows,'F2L',27,cache), null);
  assert.deepEqual(await recheckCase([],'PLL','H',cache), {checked:0,matched:0,failed:0});
});

test('statistics palette defaults to home and can have independent neon and light modes', () => {
  const home = normalizePersonalization({theme:'midnight',statsTheme:'invalid'});
  assert.equal(statisticsAppearance(home)['data-theme'],'midnight');
  const p = normalizePersonalization({...home,statsTheme:'neon',statsNeon:'green'});
  assert.equal(statisticsAppearance(p).style['--accent'],'#a6ff00');
  assert.equal(statisticsAppearance({...p,statsTheme:'light'})['data-dark'],'false');
  assert.equal(p.theme,'midnight');
});

test('mixed setup sequences on both sides preserve indexes and inner U in all four yaw frames', () => {
  for (const [set, alg] of [['OLL',"R U R' U R U2 R'"], ['PLL',"R U R' U' R' F R2 U' R' U' R U R' F'"]]) {
    for (const yaw of [[],['y'],['y2'],["y'"]]) {
      const body = alg.split(' ').map(m => remapMoveByRotations(m, yaw));
      for (const prefix of ["U y'", "y U' y", "U' U", "U2 y2 U y'"]) {
        const moves = [...prefix.split(' '), ...body].map((m,i) => ({ m, t: 100*i }));
        const template = "y U' y " + alg;
        const matches = matchRecordedAlgorithm(moves, template, { ignoreBoundaryU:true });
        assert.ok(matches.length, set + ' ' + prefix);
        assert.equal(matches[0].find(group => !group.rotation).start, prefix.split(' ').length);
        assert.equal(algorithmKey(moves.map(move => move.m).join(' '), set), algorithmKey(template, set));
        assert.equal(matchRecordedAlgorithm(moves, template.replace("R U R'", "R D R'"), { ignoreBoundaryU:true }).length, 0);
      }
    }
  }
});

test('prefer only compatible choices in analysis and reconstruction without mutating recorded moves', () => {
  const raw = "F R U R' U' F' B U L U' L' B'".split(' ');
  const moves = raw.map((m,i) => ({ m,t:i===6 ? 501 : i*100 }));
  const scramble = raw.slice().reverse().map(m => m.endsWith("'") ? m[0] : m + "'").join(' ');
  const stages = prepareUsageStages({ moves, scramble });
  const cases = [{kind:'oll',caseId:2,start:0,end:moves.length}];
  const count = preferences => createUsageMatcher('OLL', item, preferences)(stages);
  const replay = preferences => catalogInterpretations(moves, cases, {preferences});
  // Another expanded variant has the same physical turns as variants 1 and 5.
  const hits = (...indices) => item.algs.map((_, i) => Number(indices.includes(i)));
  assert.deepEqual(count(), hits(0,4,13));
  assert.deepEqual(count(prefs), hits(0));
  assert.equal(replay(prefs).get(0).label, 'F');
  const other = { [key(4)]: {used:true} };
  assert.deepEqual(count(other), hits(4));
  assert.equal(replay(other).get(0).label, 'f');
  const incompatible = { [key(1)]: {used:true} };
  assert.deepEqual(count(incompatible), count());
  assert.deepEqual(replay(incompatible), replay());
  assert.deepEqual(moves.map(m => m.m), raw);
});

test('preferences survive profile and backup round trips and invalid entries are ignored', () => {
  const profile = normalizePersonalization({algorithmPreferences:prefs});
  assert.deepEqual(profile.algorithmPreferences, prefs);
  const json = exportBackup([], prefs);
  assert.deepEqual(parseBackup(json), []);
  assert.deepEqual(normalizePreferences(JSON.parse(json).algorithmPreferences), prefs);
  assert.deepEqual(normalizePreferences({bad:{used:true}, [key(0)]:{used:'false',level:'???'}}), {});
  assert.deepEqual(normalizePersonalization({}).algorithmPreferences, {});
  assert.equal(manualLevel(prefs, 'OLL', item), 'Learning');
  assert.equal(manualLevel({}, 'OLL', item), undefined);
  const filters = { level:'All', sort:'idAsc', used:true, query:"U y' " + item.algs[0] };
  assert.deepEqual(browseCases(libraryCases.OLL,'OLL',new Map(),{},filters,prefs), [item]);
});
