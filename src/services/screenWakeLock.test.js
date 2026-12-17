import test from 'node:test';
import assert from 'node:assert/strict';
import { startScreenWakeLock } from './screenWakeLock.js';

function eventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type); },
    emit(type) { listeners.get(type)?.(); },
    get size() { return listeners.size; },
  };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('Android enables the screen flag only while connected, even across rapid reconnects', async () => {
  const calls = [];
  const native = { async setKeepScreenOn({ enabled }) { calls.push(enabled); } };
  assert.equal(startScreenWakeLock(false, { platform: 'android', native }), undefined);
  const stop = startScreenWakeLock(true, { platform: 'android', native });
  stop();
  const stopAgain = startScreenWakeLock(true, { platform: 'android', native });
  await flush();
  assert.deepEqual(calls, [true, false, true]);
  stopAgain();
  await flush();
  assert.deepEqual(calls, [true, false, true, false]);
});

test('no wake lock or listeners are requested while the cube is disconnected', () => {
  const document = Object.assign(eventTarget(), { visibilityState: 'visible' }), window = eventTarget();
  let requests = 0;
  const navigator = { wakeLock: { request() { requests++; } } };
  assert.equal(startScreenWakeLock(false, { navigator, document, window }), undefined);
  assert.equal(requests, 0);
  assert.equal(document.size, 0);
  assert.equal(window.size, 0);
});

test('connection acquires and disconnection releases the wake lock', async () => {
  const document = Object.assign(eventTarget(), { visibilityState: 'visible' }), window = eventTarget();
  let requested = 0, released = 0;
  const sentinel = { addEventListener() {}, async release() { released++; } };
  const navigator = { wakeLock: { async request(kind) { assert.equal(kind, 'screen'); requested++; return sentinel; } } };
  const stop = startScreenWakeLock(true, { navigator, document, window });
  await flush();
  assert.equal(requested, 1);
  stop();
  await flush();
  assert.equal(released, 1);
  assert.equal(document.size, 0);
  assert.equal(window.size, 0);
  document.emit('pointerdown');
  assert.equal(requested, 1);
});

test('a late wake-lock request is released if the cube disconnects meanwhile', async () => {
  const document = Object.assign(eventTarget(), { visibilityState: 'visible' }), window = eventTarget();
  let resolveRequest, released = 0;
  const navigator = { wakeLock: { request() { return new Promise(resolve => { resolveRequest = resolve; }); } } };
  const stop = startScreenWakeLock(true, { navigator, document, window });
  stop();
  resolveRequest({ addEventListener() {}, async release() { released++; } });
  await flush();
  assert.equal(released, 1);
});

test('wake lock is released in the background and reacquired on return', async () => {
  const document = Object.assign(eventTarget(), { visibilityState: 'visible' }), window = eventTarget();
  let requested = 0, released = 0;
  const navigator = { wakeLock: { async request() { requested++; return { addEventListener() {}, async release() { released++; } }; } } };
  const stop = startScreenWakeLock(true, { navigator, document, window });
  await flush();
  document.visibilityState = 'hidden'; document.emit('visibilitychange');
  await flush();
  assert.equal(released, 1);
  document.visibilityState = 'visible'; document.emit('visibilitychange');
  await flush();
  assert.equal(requested, 2);
  stop();
});
