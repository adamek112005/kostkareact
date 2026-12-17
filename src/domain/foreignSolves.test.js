import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsTimer, parseCsTimerCsv, parseTwistyTimer } from './foreignSolves.js';

test('imports csTimer JSON sessions with milliseconds, penalties and metadata', () => {
  const input = { properties: JSON.stringify({ sessionData: JSON.stringify({ 1: { name: '3x3', opt: { scrType: '333' } }, 2: { opt: { scrType: '222so' } } }) }), session1: [[[2000, 12345], 'R U', 'comment', 100], [[-1, 15007], 'F', '', 101]], session2: [[[0, 8000], 'R', '', 102]] };
  const result = parseCsTimer(input);
  assert.equal(result.skipped, 1);
  assert.deepEqual(result.solves.map(solve => [solve.ms, solve.dnf, Boolean(solve.plus2)]), [[15007, true, false], [12345, false, true]]);
  assert.equal(result.solves[1].source.record[2], 'comment');
  assert.equal(result.solves[1].manual, true);
  assert.deepEqual(result.solves[1].moves, []);
});

test('imports Twisty Timer backup rows and skips unsupported puzzles', () => {
  const input = 'Puzzle,Category,Time(millis),Date(millis),Scramble,Penalty,Comment\n"333";"Normal";"12345";"123456";"R U";"1";"hello"\n"222";"Normal";"8000";"123457";"R";"0";""';
  const result = parseTwistyTimer(input);
  assert.equal(result.skipped, 1);
  assert.equal(result.solves[0].ms, 12345);
  assert.equal(result.solves[0].plus2, true);
  assert.equal(result.solves[0].source.comment, 'hello');
});

test('imports csTimer CSV session times with DNF and plus two', () => {
  const input = 'No.;Time;Comment;Scramble;Date;P.1\n1;14.34+;;R U;2024-01-01;12.34\n2;DNF(1:05.67);note;F;2024-01-02;';
  const result = parseCsTimerCsv(input);
  assert.deepEqual(result.solves.map(solve => [solve.ms, solve.dnf, Boolean(solve.plus2)]), [[12340, false, true], [65670, true, false]]);
});

test('rejects invalid external solves before importing anything', () => {
  assert.throws(() => parseCsTimer({ session1: [[[7, 1000], 'R']] }), /Invalid solve/);
  assert.throws(() => parseTwistyTimer('Puzzle,Category,Time(millis),Date(millis),Scramble,Penalty,Comment\n"333";"Normal";"";"1";"R";"0";""'), /Invalid solve/);
});
