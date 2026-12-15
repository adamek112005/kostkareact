import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { create } from 'react-test-renderer';
import { inspectionRemaining, useInspection } from './useInspection.js';

test('inspection uses elapsed clock time and stops at zero', () => {
  assert.equal(inspectionRemaining(1000, 1000), 15000);
  assert.equal(inspectionRemaining(1000, 4500), 11500);
  assert.equal(inspectionRemaining(1000, 17000), 0);
  assert.equal(inspectionRemaining(1000, 500), 15000);
});

test('manual inspection starts explicitly and resets at solve start, scramble change or disconnect', async () => {
  const documentBefore = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const actBefore = Object.getOwnPropertyDescriptor(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { addEventListener() {}, removeEventListener() {} } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let latest, renderer;
  let timer = { status: 'disconnected', phase: 'scrambling', scramble: 'R U', readyToSolve: false };
  function Harness({ current, enabled }) { latest = useInspection(enabled, current); return null; }
  const render = async (enabled = true) => { await act(async () => { renderer.update(React.createElement(Harness, { current: timer, enabled })); }); };
  try {
    await act(async () => { renderer = create(React.createElement(Harness, { current: timer, enabled: true })); });
    assert.equal(latest.active, false);
    await act(async () => latest.start());
    assert.equal(latest.active, true);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 120)); });
    assert.ok(latest.remaining < 15000);
    timer = { ...timer, phase: 'running' }; await render();
    assert.equal(latest.active, false);
    timer = { ...timer, phase: 'scrambling' }; await render();
    await act(async () => latest.start());
    timer = { ...timer, scramble: 'F U' }; await render();
    assert.equal(latest.active, false);
    timer = { ...timer, status: 'connected', phase: 'armed', readyToSolve: false }; await render();
    assert.equal(latest.active, false);
    timer = { ...timer, readyToSolve: true }; await render();
    assert.equal(latest.active, true);
    timer = { ...timer, status: 'disconnected' }; await render();
    assert.equal(latest.active, false);
    await act(async () => latest.start());
    await render(false);
    assert.equal(latest.active, false);
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    if (documentBefore) Object.defineProperty(globalThis, 'document', documentBefore); else delete globalThis.document;
    if (actBefore) Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', actBefore); else delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
