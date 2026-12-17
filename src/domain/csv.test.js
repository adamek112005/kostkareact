import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSolves, importSolves } from './csv.js';

test('CSV round trip preserves DNF time, exact movement clocks, cases and edits', () => {
  const solve = { id: 'one', time: 12.34, ms: 12347, dnf: true, plus2: true, scramble: "R U'", moves: [{ m: 'R', t: 0, localTimestamp: 123.456, cubeTimestamp: 22 }, { m: "U'", t: 1234, approximate: true }], cases: { o: [22, 400, 6] }, reconstructionEdits: { version: 1, source: 'abc', stages: { cross: 'R U' } } };
  assert.deepEqual(importSolves(exportSolves([solve])), [solve]);
  const duplicate = importSolves(exportSolves([solve]), ['one'])[0];
  assert.notEqual(duplicate.id, 'one');
  assert.deepEqual({ ...duplicate, id: 'one' }, solve);
});

test('old CSV files remain importable', () => {
  const imported = importSolves('Time,Scramble,Solution\n12.34,R U,R U');
  assert.equal(imported[0].time, 12.34);
  assert.equal(imported[0].moves, 'R U');
});

test('invalid embedded solve data rejects the file', () => {
  assert.throws(() => importSolves('Time,Cubert data\n12.34,not-json'), /Invalid Cubert data/);
});
