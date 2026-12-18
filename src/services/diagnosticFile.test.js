import test from 'node:test';
import assert from 'node:assert/strict';
import { saveDiagnosticFile, saveTextFile } from './diagnosticFile.js';

test('Android requests a direct diagnostic download and returns its location', async () => {
  let received;
  const contents = '{"move":"R\'","note":"zażółć"}';
  const saved = await saveDiagnosticFile(contents, {
    platform: 'android',
    plugin: { async save(data) { received = data; return { cancelled: false, location: 'downloads' }; } },
  });
  assert.deepEqual(saved, { cancelled: false, location: 'downloads' });
  assert.deepEqual(received, { contents, fileName: 'cube-diagnostics.json', mimeType: 'application/json', saveToDownloads: true });
});

test('CSV and backup export preserve the requested name and type', async () => {
  const calls = [];
  const options = { platform: 'android', plugin: { async save(data) { calls.push(data); return { cancelled: false }; } } };
  await saveTextFile('time\n12.34', { fileName: 'cube_solves.csv', mimeType: 'text/csv' }, options);
  await saveTextFile('{"solves":[]}', { fileName: 'cube_backup.json', mimeType: 'application/json' }, options);
  assert.deepEqual(calls, [
    { contents: 'time\n12.34', fileName: 'cube_solves.csv', mimeType: 'text/csv' },
    { contents: '{"solves":[]}', fileName: 'cube_backup.json', mimeType: 'application/json' },
  ]);
});

test('only one Android file picker may be open at a time', async () => {
  let finish;
  const options = { platform: 'android', plugin: { save() { return new Promise(resolve => { finish = resolve; }); } } };
  const pending = saveDiagnosticFile('{}', options);
  await assert.rejects(saveDiagnosticFile('{}', options), /Another file/);
  finish({ cancelled: false });
  assert.deepEqual(await pending, { cancelled: false });
});

test('a cancelled Android picker is not reported as a successful save', async () => {
  assert.deepEqual(await saveDiagnosticFile('{}', {
    platform: 'android', plugin: { async save() { return { cancelled: true }; } },
  }), { cancelled: true });
});

test('Android save failures are reported to the caller', async () => {
  await assert.rejects(saveDiagnosticFile('{}', {
    platform: 'android', plugin: { async save() { throw new Error('save failed'); } },
  }), /save failed/);
});

test('browser export downloads JSON and releases its temporary URL', async () => {
  let clicked = false, revoked = null, blob;
  const link = { click() { clicked = true; } };
  const browser = {
    document: { createElement(tag) { assert.equal(tag, 'a'); return link; } },
    URL: { createObjectURL(value) { blob = value; return 'blob:diagnostics'; }, revokeObjectURL(value) { revoked = value; } },
    setTimeout(callback) { callback(); },
  };
  assert.deepEqual(await saveDiagnosticFile('{"test":1}', { platform: 'web', browser }), { cancelled: false });
  assert.equal(clicked, true);
  assert.equal(link.download, 'cube-diagnostics.json');
  assert.equal(link.href, 'blob:diagnostics');
  assert.equal(blob.type, 'application/json');
  assert.equal(await blob.text(), '{"test":1}');
  assert.equal(revoked, 'blob:diagnostics');
});
