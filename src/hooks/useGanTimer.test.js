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

test('only an accidental loss reconnects the original native cube, late events are ignored', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { visibilityState: 'visible' } });
  const connections = [];
  const app = await setup(async (emit, options) => {
    connections.push({ emit, options });
    return { close() {}, reconnectDeviceId: 'one' };
  });
  try {
    await act(async () => app.timer.connect());
    await act(async () => connections[0].emit({ type: 'DISCONNECT', reason: 'bluetooth' }));
    assert.equal(app.timer.status, 'disconnected');
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1050)); });
    assert.equal(app.timer.status, 'connected');
    assert.equal(connections[1].options.expectedDeviceId, 'one');
    assert.equal(connections[1].options.reconnect, true);
    await act(async () => connections[0].emit({ type: 'DISCONNECT', reason: 'bluetooth' }));
    assert.equal(app.timer.status, 'connected');
    await act(async () => app.timer.disconnect());
    assert.equal(app.timer.status, 'disconnected');
  } finally {
    await app.dispose();
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  }
});
