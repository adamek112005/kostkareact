import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_PACKAGE, SIGNING_CERT_SHA256, UPDATE_APK_URL, parseAvailableUpdate } from './appUpdates.js';

const valid = { versionCode: 12, versionName: '1.0.12', packageName: APP_PACKAGE, certificateSha256: SIGNING_CERT_SHA256, apkUrl: UPDATE_APK_URL, sha256: 'a'.repeat(64) };

test('notifies only when a validated newer version exists', () => {
  assert.deepEqual(parseAvailableUpdate(valid, 11), { versionCode: 12, versionName: '1.0.12', apkUrl: UPDATE_APK_URL });
  assert.equal(parseAvailableUpdate(valid, 12), null);
  assert.equal(parseAvailableUpdate(valid, 13), null);
});

test('rejects wrong package, signing certificate, download host or malformed metadata', () => {
  for (const change of [{ packageName: 'other' }, { certificateSha256: 'b'.repeat(64) }, { apkUrl: 'https://other.example/Cubert.apk' }, { versionCode: 1.5 }, { versionName: '<script>' }, { sha256: 'incorrect' }, { versionCode: 2100000001 }]) {
    assert.equal(parseAvailableUpdate({ ...valid, ...change }, 1), null);
  }
  assert.equal(parseAvailableUpdate(null, 1), null);
  assert.equal(parseAvailableUpdate(valid, NaN), null);
});
