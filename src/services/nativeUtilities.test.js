import test from 'node:test';
import assert from 'node:assert/strict';
import { copyText } from './nativeUtilities.js';

test('Android copies the exact reconstructed moves through its native clipboard', async () => {
  let received;
  await copyText("R U R' U'", { platform: 'android', plugin: { async copyText(data) { received = data; } } });
  assert.deepEqual(received, { text: "R U R' U'" });
});

test('browser copy reports unavailable or rejected clipboard access', async () => {
  await assert.rejects(copyText('R', { platform: 'web', navigator: {} }), /unavailable/);
  await assert.rejects(copyText('R', { platform: 'web', navigator: { clipboard: { async writeText() { throw new Error('denied'); } } } }), /denied/);
  let copied;
  await copyText('R2', { platform: 'web', navigator: { clipboard: { async writeText(value) { copied = value; } } } });
  assert.equal(copied, 'R2');
});
