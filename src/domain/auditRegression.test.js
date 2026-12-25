import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsTimer } from './foreignSolves.js';
import { combineHistory, planBackupImport } from './backup.js';
import { summarizeSolves, trimmedMean } from './statistics.js';
import { createStatisticsCache } from './statisticsCache.js';
import { getSummarySelections } from './summarySelections.js';
import { calibrateSolveMoves } from './calibrateSolveMoves.js';

test('distinct dated attempts, edits and sessions survive deduplication, invalid values do not become zero', () => {
  const attempts = [[0, 1000], [0, 1000], [0, null], [0, ' ']].map((pair, i) => [pair, '', '', 1700000000 + i]);
  const { solves, invalid } = parseCsTimer({ session1: attempts });
  assert.equal(invalid, 2);
  assert.equal(planBackupImport(solves, []).imported.length, 2);
  assert.equal(planBackupImport(parseCsTimer({ session1: attempts }).solves, solves).imported.length, 0);
  const original = solves[0], update = { ...original, reconstructionEdits: { version: 2, stages: { oll: 'U' } } };
  assert.equal(planBackupImport([update], solves).imported.length, 1);
  assert.equal(planBackupImport([update], solves, true, true).corrections.size, 1);
  assert.equal(planBackupImport([{ ...original, sessionId: 'other' }], solves).imported.length, 1);
  const old = [{time: 10, solvedAt:'2020-05-01'}, {time:2}];
  assert.deepEqual(combineHistory(old, solves), [solves[0], old[1], solves[1], old[0]]);
  assert.deepEqual(combineHistory(old, solves, 'append'), old.concat(solves));
});

test('restoring all repeated occurrences keeps their multiplicity and remains idempotent', () => {
  const local = {id: 1, time: 12, scramble: "R U'", moves: []};
  const rows = [local, {...local, id:2}, {...local, id:3}];
  const restore = existing => planBackupImport(rows, existing, true, false, {preserveOccurrences:true});
  assert.deepEqual(restore([]).imported, rows);
  assert.deepEqual(restore([local]).imported, rows.slice(1));
  assert.equal(restore(rows).imported.length, 0);
});

test('zero and unverified times never become PB, unreliable splits do not bias Fluency', async () => {
  const rows = [{time:0}, {time:.01,unverifiedTime:true}, {time:10, timingApproximate:true}, {time:11}, {time:12,dnf:true,plus2:true}];
  assert.equal(summarizeSolves(rows).best,'10.00');
  assert.equal(summarizeSolves(rows).plus2,0);
  assert.equal(getSummarySelections(rows).Best.value,'10.00');
  assert.equal(trimmedMean(rows,5),'—');
  const stats = await createStatisticsCache({ indexedDB:null,computeFluency: s => s.time * 5 }).statistics(rows);
  assert.equal(stats.averageFluency,'55.0%');
});

test('batched Bluetooth samples retain relative times and cannot produce a zero PB', () => {
  const moves = [0,100,200].map(ms => ({t:0, localTimestamp:1234,cubeTimestamp:900+ms}));
  const timing = calibrateSolveMoves(moves, 0);
  assert.equal(timing.uncertain,true);
  assert.equal(timing.duration,200);
  assert.deepEqual(timing.moves.map(m=>m.t),[0,100,200]);
  assert.equal(calibrateSolveMoves(moves,20).duration,200);
});
