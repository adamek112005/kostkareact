import test from 'node:test';
import assert from 'node:assert/strict';
import { caseSignature, cachedCases, compactCaseEntries, analyzeCases, saveCaseEntries } from './caseCache.js';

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
test('old cached signatures are reused and compacted without accepting stale data', () => {
  const original = { id: 20, scramble: 'R U', moves: Array.from({ length: 60 }, (_, i) => ({ m: i % 2 ? 'R' : 'U', t: i * 120, localTimestamp: 123000.125 + i, cubeTimestamp: 56000 + i })) };
  const legacy = JSON.stringify([original.scramble, original.moves]);
  const cache = new Map([['20', { signature: legacy, cases }]]);
  assert.deepEqual(cachedCases(cache, original), cases);
  const entries = compactCaseEntries(cache, [original]);
  assert.equal(entries.length, 1);
  assert.ok(entries[0][1].signature.length < legacy.length);
  assert.deepEqual(cachedCases(cache, original), cases);
  assert.equal(cachedCases(cache, { ...original, scramble: 'F' }), null);
});
