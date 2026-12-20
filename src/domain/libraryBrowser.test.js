import test from 'node:test';
import assert from 'node:assert/strict';
import { browseCases, libraryStats } from './libraryBrowser.js';
import { libraryCases } from './libraryCases.js';
import { SPEEDCUBEDB_CASES } from './speedcubedbCases.js';

const rows = [
  { cases: { o:[1,1200], p:['T',1100] } },
  { cases: { o:['1',0] } },
  { cases: { o:[3,2000] } },
  { cases: { o:[3,1000] }, timingApproximate:true },
  { cases: { o:[2,1300] }, dnf:true },
  { cases: { o:[2,900] }, manual:true },
];
const list = (options, set='OLL', items=libraryCases[set]) =>
  browseCases(items, set, libraryStats(rows,set), {OLL1:5, OLL3:2}, {
    query:'', group:'', level:'All', sort:'idAsc', ...options,
  }).map(c => c.id);

test('case search handles names, numbering, PLL aliases and advanced groups', () => {
  assert.deepEqual(list({query:'runway'}), [1]);
  assert.deepEqual(list({query:'oll 22'}), [22]);
  assert.deepEqual(list({query:'T-perm'},'PLL'), ['T']);
  assert.deepEqual(list({query:'AF2L 1a', group:'Trapped Corner'},'F2L',SPEEDCUBEDB_CASES), ['scdb-1a']);
  assert.equal(list({sort:'idDesc'},'F2L')[0],41);
});

test('filters combine mastery and occurrences, times without reliable samples sort last', () => {
  assert.deepEqual(list({seen:'yes',level:'Learning'}), [3]);
  assert.deepEqual(list({seen:'yes',level:'Learned'}), [1]);
  assert.equal(list({seen:'no'}).length,55);
  assert.deepEqual(list({sort:'timeDesc'}).slice(0,2), [3,1]);
  assert.deepEqual(list({sort:'timeAsc'}).slice(0,2), [1,3]);
  assert.deepEqual(list({sort:'countDesc'}).slice(0,2), [1,3]);
  assert.equal(libraryStats(rows,'OLL').get('1').mean,1200);
  assert.equal(libraryStats(rows,'F2L').size,0);
});
