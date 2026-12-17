import test from 'node:test';
import assert from 'node:assert/strict';
import { exportBackup, parseBackup, planBackupImport } from './backup.js';
import { NEW_SOLVE_MOVE_FORMAT } from './newSolveMoves.js';

const original = { id: 1, time: 12.34, ms: 12340, scramble: "R U'", moves: [{ m: 'R', t: 0 }, { m: "U'", t: 930 }], dnf: false, plus2: true, cases: { o: [22, 400, 6] } };
test('backup preserves timed moves and all solve fields', () => {
  assert.deepEqual(parseBackup(exportBackup([original])), [original]);
});
test('duplicate detection uses solve data, handles repeated file entries and ID collisions', () => {
  const different = { ...original, id: 1, scramble: 'F2', moves: [] };
  const plan = planBackupImport([{ ...original, id: 2 }, different, { ...different, id: 3 }], [original]);
  assert.equal(plan.duplicates, 2);
  assert.equal(plan.imported.length, 1);
  assert.notEqual(plan.imported[0].id, 1);
  assert.equal(planBackupImport([original], [original], false).imported.length, 1);
});
test('invalid backup is rejected before import', () => {
  assert.throws(() => parseBackup('{'));
  assert.throws(() => parseBackup(JSON.stringify({ format: 'smart-cube-timer-backup', version: 1, solves: [{time: 3, moves: [{m: 'R', t: -1}]}] })));
  assert.throws(() => parseBackup(JSON.stringify({ format: 'smart-cube-timer-backup', version: 2, solves: [] })));
});

test('JSON export contains new timed pairs, preserves old records and imports both', () => {
  const newer = { id: 'new', time: 1, ms: 1000, solvedAt: '2026-12-17T15:22:13.123Z', moveFormat: NEW_SOLVE_MOVE_FORMAT, moves: [{ m: 'R', t: 0 }, { m: 'U', t: 500, approximate: true }], dnf: false, cases: { o: [22, 500, 2] } };
  const older = { ...original, timingMethod: 'cube-calibrated', moves: [{ m: 'R', t: 0, localTimestamp: 10, cubeTimestamp: 100 }] };
  const exported = exportBackup([newer, older]);
  const data = JSON.parse(exported);
  assert.deepEqual(data.solves[0].moves, [['R', 0], ['U', 500, true]]);
  assert.deepEqual(data.solves[1], older);
  assert.deepEqual(parseBackup(exported), [newer, older]);
});

test('each solve occupies one line without losing old data, exact times or edits', () => {
  const old = { ...original, note: 'Line one\nLine two', moves: [{ m: 'R', t: 0.125, localTimestamp: 12.25, cubeTimestamp: 204 }], reconstructionEdits: { version: 1, source: 'keep', stages: { cross: 'R U' } } };
  const newer = { id: 'new', time: 1, ms: 1000, solvedAt: '2026-12-17T15:22:13.123Z', moveFormat: NEW_SOLVE_MOVE_FORMAT, moves: [{ m: 'R', t: 0 }, { m: 'U', t: 500.125, approximate: true }], dnf: false };
  const exported = exportBackup([old, newer]);
  const data = JSON.parse(exported);
  assert.deepEqual(parseBackup(exported), [old, newer]);
  assert.equal(exported.split('\n').filter(line => /^\s*\{"id":/.test(line)).length, 2);
  assert.ok(Buffer.byteLength(exported) < Buffer.byteLength(JSON.stringify(data, null, 2)));
  assert.deepEqual(parseBackup(exportBackup([])), []);
});
