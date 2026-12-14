import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { create } from 'react-test-renderer';
import { usePersonalization } from './usePersonalization.js';

async function setup(auth) {
  const keys = ['document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT'];
  const original = Object.fromEntries(keys.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const values = new Map(), css = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) } });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { documentElement: { dataset: {}, style: { setProperty: (key, value) => css.set(key, value), removeProperty: key => css.delete(key) } } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let latest, renderer;
  function Harness({ currentAuth }) { latest = usePersonalization(currentAuth); return null; }
  await act(async () => { renderer = create(React.createElement(Harness, { currentAuth: auth })); });
  return { get model() { return latest; }, values, css,
    rerender: async currentAuth => act(async () => { renderer.update(React.createElement(Harness, { currentAuth })); }),
    dispose: async () => { await act(async () => renderer.unmount()); for (const [key, descriptor] of Object.entries(original)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } },
  };
}

test('guest preview can be cancelled, saved and reset without touching another profile', async () => {
  const app = await setup({ loading: false, user: null });
  try {
    await act(async () => { app.model.begin(); });
    await act(async () => { app.model.update(p => ({ ...p, fontSize: 115 })); });
    assert.equal(app.css.get('--personal-font-size'), '115%');
    await act(async () => { app.model.cancel(); });
    assert.equal(app.css.get('--personal-font-size'), '100%');
    await act(async () => { app.model.begin(); });
    await act(async () => { app.model.update(p => ({ ...p, fontSize: 110 })); });
    await act(async () => { await app.model.save(); });
    assert.equal(JSON.parse(app.values.get('cube_personalization_v1:guest')).profile.fontSize, 110);
    await act(async () => { app.model.reset(); });
    assert.equal(app.css.get('--personal-font-size'), '100%');
    await act(async () => { app.model.cancel(); });
    assert.equal(app.css.get('--personal-font-size'), '110%');
  } finally { await app.dispose(); }
});

test('signed-in profile syncs on save and keeps failed updates locally for retry', async () => {
  let shouldFail = false, remote;
  const user = { id: 'alice', user_metadata: { cube_personalization: { fontSize: 120 } } };
  const auth = { loading: false, user, updatePersonalization: async profile => { if (shouldFail) throw new Error('offline'); remote = profile; } };
  const app = await setup(auth);
  try {
    assert.equal(app.model.profile.fontSize, 120);
    await act(async () => { app.model.begin(); });
    await act(async () => { app.model.update(p => ({ ...p, fontSize: 105 })); });
    await act(async () => { await app.model.save(); });
    assert.equal(remote.fontSize, 105);
    assert.equal(JSON.parse(app.values.get('cube_personalization_v1:alice')).dirty, false);
    shouldFail = true;
    await act(async () => { app.model.update(p => ({ ...p, fontSize: 125 })); });
    await act(async () => { await app.model.save(); });
    const stored = JSON.parse(app.values.get('cube_personalization_v1:alice'));
    assert.equal(stored.profile.fontSize, 125);
    assert.equal(stored.dirty, true);
    assert.match(app.model.message, /sync failed/i);
    await app.rerender({ loading: false, user: null });
    assert.notEqual(app.model.profile.fontSize, 125);
    await app.rerender(auth);
    assert.equal(app.model.profile.fontSize, 125);
  } finally { await app.dispose(); }
});
