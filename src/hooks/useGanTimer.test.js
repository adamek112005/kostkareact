import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { create } from 'react-test-renderer';
import { useGanTimer } from './useGanTimer.js';

async function setup(connectCube) {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalAct = globalThis.IS_REACT_ACT_ENVIRONMENT;
  const fakeWindow = new EventTarget();
  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let latest, renderer;
  function Harness() { latest = useGanTimer(() => {}, connectCube); return null; }
  await act(async () => { renderer = create(React.createElement(Harness)); });
  return {
    get timer() { return latest; },
    hide: () => act(() => fakeWindow.dispatchEvent(new Event('pagehide'))),
    async dispose() {
      await act(async () => renderer.unmount());
      if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
      else delete globalThis.window;
      globalThis.IS_REACT_ACT_ENVIRONMENT = originalAct;
    },
  };
}

test('page exit disconnects an active cube and updates the timer state', async () => {
  const reasons = [];
  const instance = await setup(async () => ({ deviceName: 'Test', close: reason => reasons.push(reason) }));
  try {
    await act(async () => { await instance.timer.connect(); });
    assert.equal(instance.timer.status, 'connected');
    await instance.hide();
    assert.equal(instance.timer.status, 'disconnected');
    assert.deepEqual(reasons, ['pagehide']);
  } finally { await instance.dispose(); }
});

test('a connection completed after page exit is closed instead of being retained', async () => {
  let resolveConnection;
  const reasons = [];
  const instance = await setup(() => new Promise(resolve => { resolveConnection = resolve; }));
  try {
    let connecting;
    await act(async () => { connecting = instance.timer.connect(); });
    assert.equal(instance.timer.status, 'connecting');
    await instance.hide();
    assert.equal(instance.timer.status, 'disconnected');
    await act(async () => { resolveConnection({ deviceName: 'Test', close: reason => reasons.push(reason) }); await connecting; });
    assert.equal(instance.timer.status, 'disconnected');
    assert.deepEqual(reasons, ['pagehide']);
  } finally { await instance.dispose(); }
});

test('a connection completed after unmount is closed', async () => {
  let resolveConnection, connecting;
  const reasons = [];
  const instance = await setup(() => new Promise(resolve => { resolveConnection = resolve; }));
  await act(async () => { connecting = instance.timer.connect(); });
  await instance.dispose();
  resolveConnection({ deviceName: 'Test', close: reason => reasons.push(reason) });
  await connecting;
  assert.deepEqual(reasons, ['pagehide']);
});
