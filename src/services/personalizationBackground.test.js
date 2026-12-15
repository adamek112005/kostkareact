import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { createPersonalizationBackgroundStore, validateBackgroundImage } from './personalizationBackground.js';

test('background images persist independently for each account', async () => {
  const indexedDB = new IDBFactory();
  const image = new Blob(['image'], { type: 'image/png' });
  const first = createPersonalizationBackgroundStore({ indexedDB });
  await first.write('guest', image);
  await first.write('alice', new Blob(['other'], { type: 'image/webp' }));
  const again = createPersonalizationBackgroundStore({ indexedDB });
  assert.equal(await (await again.read('guest')).text(), 'image');
  assert.equal(await (await again.read('alice')).text(), 'other');
  await again.write('guest', null);
  assert.equal(await again.read('guest'), null);
  assert.equal(await (await again.read('alice')).text(), 'other');
});

test('invalid and oversized image files are rejected', () => {
  assert.throws(() => validateBackgroundImage(new Blob(['x'], { type: 'text/html' })), /image file/);
  assert.throws(() => validateBackgroundImage(new Blob([], { type: 'image/png' })), /25 MB/);
  assert.throws(() => validateBackgroundImage(new Blob([new Uint8Array(25 * 1024 * 1024 + 1)], { type: 'image/png' })), /25 MB/);
  assert.equal(validateBackgroundImage(new Blob(['x'], { type: 'image/avif' })).type, 'image/avif');
});
