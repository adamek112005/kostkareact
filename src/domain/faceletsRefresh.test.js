import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleFaceletsRefresh } from './faceletsRefresh.js';

test('routine refreshes wait for a pause outside a solve and never run during one', async () => {
  const calls = [];
  const timers = new Map();
  let next = 0;
  const options = { schedule: (callback, delay) => { const id = ++next; timers.set(id, { callback, delay }); return id; }, cancel: id => timers.delete(id) };
  const state = { phase: 'scrambling', connection: { send: async (...args) => { calls.push(args); } } };
  scheduleFaceletsRefresh(state, 'after_move', options);
  const original = state.faceletsTimer;
  scheduleFaceletsRefresh(state, 'after_move', options);
  assert.equal(timers.has(original), false);
  assert.equal(timers.get(state.faceletsTimer).delay, 750);
  state.phase = 'running';
  timers.get(state.faceletsTimer).callback();
  assert.deepEqual(calls, []);
  scheduleFaceletsRefresh(state, 'after_move', options);
  assert.equal(state.faceletsTimer, null);
  state.phase = 'scrambling';
  scheduleFaceletsRefresh(state, 'after_move', options);
  timers.get(state.faceletsTimer).callback();
  assert.deepEqual(calls, [['REQUEST_FACELETS', { reason: 'after_move' }]]);
});

test('mismatch probes wait until outside the solve and ignore stale connections', () => {
  const calls = [];
  let callback;
  const options = { schedule: fn => { callback = fn; return 1; }, cancel: () => {} };
  const state = { phase: 'running', connection: { send: async (...args) => calls.push(args) } };
  scheduleFaceletsRefresh(state, 'mismatch', options);
  assert.equal(callback, undefined);
  state.phase = 'interrupted';
  scheduleFaceletsRefresh(state, 'mismatch', options);
  state.phase = 'running';
  callback();
  assert.equal(calls.length, 0);
  state.phase = 'interrupted';
  scheduleFaceletsRefresh(state, 'mismatch', options);
  callback();
  assert.deepEqual(calls, [['REQUEST_FACELETS', { reason: 'mismatch' }]]);
  scheduleFaceletsRefresh(state, 'mismatch', options);
  state.connection = null;
  callback();
  assert.equal(calls.length, 1);
});
