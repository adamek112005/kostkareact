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

async function reconnectSetup(t, onConnect) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { visibilityState: 'visible' } });
  const calls = [];
  const app = await setup(async (emit, options) => {
    calls.push({ emit, options });
    if (options.reconnect) await onConnect?.(calls.length - 1, emit);
    return { close() {}, reconnectDeviceId: 'original' };
  });
  t.after(async () => {
    await app.dispose();
    if (doc) Object.defineProperty(globalThis, 'document', doc);
    else delete globalThis.document;
  });
  await act(async () => app.timer.connect());
  const lose = () => act(async () => calls.at(-1).emit({ type: 'DISCONNECT', reason: 'bluetooth' }));
  const tick = ms => act(async () => { t.mock.timers.tick(ms); });
  return { app, calls, lose, tick };
}

test('retries the same cube after a failed connection and a dropped handshake, then stops on success', async t => {
  const { app, calls, lose, tick } = await reconnectSetup(t, (n, emit) => {
    if (n === 1) throw new Error('GATT disconnected: 8');
    if (n === 2) emit({ type: 'DISCONNECT', reason: 'bluetooth' });
  });
  await lose();
  for (const [index, delay] of [1000, 3000, 6000].entries()) {
    await tick(delay - 1);
    assert.equal(calls.length, index + 1);
    await tick(1);
    assert.equal(calls.length, index + 2);
    assert.equal(calls.at(-1).options.expectedDeviceId, 'original');
  }
  await tick(60000);
  assert.equal(app.timer.status, 'connected');
  assert.equal(calls.length, 4);
  const log = app.timer.getDiagnostics();
  assert.equal(log.summary.reconnectFailures, 2);
  assert.equal(log.summary.reconnects, 1);
  assert.equal(log.entries.find(e => e.type === 'connect_failed').gattStatus, 8);
  assert.ok(!JSON.stringify(log).includes('original'));
});

test('three unsuccessful automatic attempts leave manual connection available', async t => {
  const { app, calls, lose, tick } = await reconnectSetup(t, () => { throw new Error('offline'); });
  await lose();
  for (const ms of [1000, 3000, 6000, 60000]) await tick(ms);
  assert.equal(calls.length, 4);
  assert.equal(app.timer.status, 'disconnected');
  assert.match(app.timer.message, /press Connect/);
  await act(async () => app.timer.connect());
  assert.equal(app.timer.status, 'connected');
});

test('a pending retry cannot override manual timing, a new connection, disconnect or page exit', async t => {
  const { app, calls, lose, tick } = await reconnectSetup(t);
  await lose();
  await act(async () => app.timer.connect());
  await tick(1000);
  assert.equal(calls.length, 2);
  await lose();
  await act(async () => app.timer.disconnect());
  await tick(1000);
  assert.equal(calls.length, 2);
  await act(async () => app.timer.connect());
  await lose();
  await app.hide();
  await tick(1000);
  assert.equal(calls.length, 3);
  await act(async () => app.timer.connect());
  await lose();
  await act(async () => { app.timer.reuseScramble('R U F'); app.timer.startManual(); });
  assert.equal(app.timer.manual, true);
  await act(async () => app.timer.stopManual());
  await tick(1000);
  assert.equal(calls.length, 4);
});

test('rapid reconnect and drop cycles are bounded', async t => {
  const { calls, lose, tick } = await reconnectSetup(t);
  for (const ms of [1000, 3000, 6000, 60000]) {
    await lose();
    await tick(ms);
  }
  assert.equal(calls.length, 4);
  assert.equal(calls.at(-1).options.reconnect, true);
});

test('a hidden app does not automatically connect', async t => {
  const { calls, lose, tick } = await reconnectSetup(t);
  await lose();
  document.visibilityState = 'hidden';
  await tick(1000);
  assert.equal(calls.length, 1);
});
