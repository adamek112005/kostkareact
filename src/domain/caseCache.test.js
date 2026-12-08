import test from 'node:test';
import assert from 'node:assert/strict';
import { caseSignature, cachedCases, analyzeCases, saveCaseEntries } from './caseCache.js';

const solve = { id: 12, scramble: "R U R'", moves: [{ m: 'U', t: 10 }, { m: "R'", t: 75 }] };
const cases = { o: [22, 300, 6], p: null, f: [] };
test('cache accepts only the matching solve and move timing', () => {
  const cache = new Map([['12', { signature: caseSignature(solve), cases }]]);
  assert.deepEqual(cachedCases(cache, solve), cases);
  assert.equal(cachedCases(cache, { ...solve, scramble: 'F' }), null);
  assert.equal(cachedCases(cache, { ...solve, moves: [{ m: 'U', t: 11 }] }), null);
  assert.deepEqual(cachedCases(cache, { ...solve, dnf: true }), cases);
  assert.equal(cachedCases(cache, { ...solve, id: 13 }), null);
});
test('analysis handles older string moves and unavailable persistence safely', async () => {
  assert.ok(Array.isArray(analyzeCases({ scramble: 'R', moves: "R'@500" }).f));
  await assert.doesNotReject(saveCaseEntries([['12', { signature: caseSignature(solve), cases }]]));
});
