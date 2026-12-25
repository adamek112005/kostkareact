import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { Capacitor } from '@capacitor/core';
import { APP_PACKAGE, SIGNING_CERT_SHA256, UPDATE_APK_URL } from '../domain/appUpdates.js';
import { useAppUpdates } from './useAppUpdates.js';

test('checks Android updates when idle and never checks while solving', async () => {
  const original = { window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch, platform: Capacitor.getPlatform, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = new EventTarget();
  globalThis.document = { visibilityState: 'visible' };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  Capacitor.getPlatform = () => 'android';
  let requests = 0, update, renderer;
  globalThis.fetch = async () => { requests++; return { ok: true, async json() { return { versionCode: 2, versionName: '1.0.2', packageName: APP_PACKAGE, certificateSha256: SIGNING_CERT_SHA256, apkUrl: UPDATE_APK_URL, sha256: 'a'.repeat(64) }; } }; };
  function Harness({ enabled }) { update = useAppUpdates(enabled); return null; }
  try {
    await act(async () => { renderer = create(React.createElement(Harness, { enabled: false })); });
    window.dispatchEvent(new Event('focus'));
    assert.equal(requests, 0);
    await act(async () => { renderer.update(React.createElement(Harness, { enabled: true })); await new Promise(resolve => setTimeout(resolve, 5)); });
    assert.equal(update?.versionCode, 2);
    for (let i=0; i<20; i++) {
      await act(async () => renderer.update(React.createElement(Harness, { enabled:false })));
      await act(async () => renderer.update(React.createElement(Harness, { enabled:true })));
      window.dispatchEvent(new Event('focus'));
    }
    assert.equal(requests, 1);
    await act(async () => { renderer.update(React.createElement(Harness, { enabled: false })); });
    window.dispatchEvent(new Event('focus'));
    assert.equal(requests, 1);
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    globalThis.window = original.window; globalThis.document = original.document; globalThis.fetch = original.fetch;
    globalThis.IS_REACT_ACT_ENVIRONMENT = original.act; Capacitor.getPlatform = original.platform;
  }
});

test('does not contact the update service in a normal browser', async () => {
  const original = { window: globalThis.window, platform: Capacitor.getPlatform, fetch: globalThis.fetch, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = new EventTarget(); globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  Capacitor.getPlatform = () => 'web';
  let requests = 0, renderer;
  globalThis.fetch = async () => { requests++; throw new Error('unexpected'); };
  function Harness() { useAppUpdates(true); return null; }
  try {
    await act(async () => { renderer = create(React.createElement(Harness)); });
    window.dispatchEvent(new Event('focus'));
    assert.equal(requests, 0);
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    globalThis.window = original.window; globalThis.fetch = original.fetch; globalThis.IS_REACT_ACT_ENVIRONMENT = original.act; Capacitor.getPlatform = original.platform;
  }
});
