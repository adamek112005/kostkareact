import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { IDBFactory } from 'fake-indexeddb';

test('saving a solve stays local until a transfer is explicitly requested', async () => {
  const original = { window: globalThis.window, indexedDB: globalThis.indexedDB, localStorage: globalThis.localStorage, BroadcastChannel: globalThis.BroadcastChannel, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  const calls = [];
  globalThis.window = new EventTarget();
  globalThis.indexedDB = new IDBFactory();
  globalThis.localStorage = { getItem() { return null; } };
  globalThis.BroadcastChannel = undefined;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { supabase } = await import('../services/supabaseClient.js');
  const { useSolves } = await import('./useSolves.js');
  original.from = supabase.from;
  supabase.from = table => {
    calls.push(table);
    return { async upsert() { return { error: null }; }, select() { return this; }, eq() { return this; }, is() { return this; }, async order() { return { data: [], error: null }; }, then(resolve) { return Promise.resolve({ data: [], error: null }).then(resolve); } };
  };
  let state, renderer;
  function Harness() { state = useSolves({ loading: false, user: { id: 'local-user' } }); return null; }
  try {
    await act(async () => { renderer = create(React.createElement(Harness)); await new Promise(resolve => setTimeout(resolve, 20)); });
    await act(async () => { await state.add({ id: 'manual-result', time: 12, manual: true }); });
    assert.equal(state.solves[0].id, 'manual-result');
    assert.equal(calls.includes('cube_solves'), false);
    assert.equal(calls.includes('cube_transfers'), false);
    await act(async () => renderer.unmount());
  } finally {
    supabase.auth.stopAutoRefresh();
    supabase.from = original.from;
    globalThis.window = original.window; globalThis.indexedDB = original.indexedDB; globalThis.localStorage = original.localStorage;
    globalThis.BroadcastChannel = original.BroadcastChannel; globalThis.IS_REACT_ACT_ENVIRONMENT = original.act;
  }
});
