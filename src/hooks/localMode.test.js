import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { IDBFactory } from 'fake-indexeddb';
import { createAuthStorage } from '../services/authStorage.js';
import { createAccountSolveStorage } from '../services/accountSolveStorage.js';
import { readLocalIdentity } from './useLocalIdentity.js';
import { useSolves } from './useSolves.js';

test('local mode retains the previous account history without any cloud requests', async () => {
  const original = { window: globalThis.window, indexedDB: globalThis.indexedDB, localStorage: globalThis.localStorage, BroadcastChannel: globalThis.BroadcastChannel, fetch: globalThis.fetch, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = new EventTarget();
  globalThis.indexedDB = new IDBFactory();
  globalThis.localStorage = { getItem() { return null; } };
  globalThis.BroadcastChannel = undefined;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let requests = 0, state, renderer;
  globalThis.fetch = async () => { requests++; throw new Error('Unexpected network request'); };
  try {
    const storage = createAuthStorage();
    await storage.setItem('sb-zpakjerzqaydyylizbrj-auth-token', JSON.stringify({ user: { id: 'existing-user', user_metadata: { nickname: 'Local' } }, access_token: 'not-exposed' }));
    const user = await readLocalIdentity(storage);
    assert.deepEqual(user, { id: 'existing-user', user_metadata: { nickname: 'Local' } });
    const account = createAccountSolveStorage(user.id);
    await account.initialize([], [{ id: 'previous', time: 12 }]);
    function Harness() { state = useSolves({ loading: false, user, localOnly: true }); return null; }
    await act(async () => { renderer = create(React.createElement(Harness)); await new Promise(resolve => setTimeout(resolve, 20)); });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
    assert.equal(state.solves[0].id, 'previous');
    await act(async () => { await state.add({ id: 'new', time: 10 }); await state.reload(); });
    assert.deepEqual(state.solves.map(solve => solve.id), ['new', 'previous']);
    await act(async () => { await state.moveSolves('main','practice',['new']); await state.reload(); });
    assert.equal(state.solves[0].sessionId,'practice');
    await act(async () => { await state.removeAll('practice'); await state.reload(); });
    assert.deepEqual(state.solves.map(row=>row.id),['previous']);
    await assert.rejects(state.sendTransfer(['device']), /unavailable/);
    await act(async () => { await state.removeAll(); });
    assert.deepEqual(state.solves, []);
    assert.deepEqual(await account.existing(), []);
    await act(async () => { await state.reload(); });
    assert.deepEqual(state.solves, []);
    assert.equal(requests, 0);
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    globalThis.window = original.window; globalThis.indexedDB = original.indexedDB; globalThis.localStorage = original.localStorage;
    globalThis.BroadcastChannel = original.BroadcastChannel; globalThis.fetch = original.fetch; globalThis.IS_REACT_ACT_ENVIRONMENT = original.act;
  }
});

test('local mode works without a previous login', async () => {
  const storage = createAuthStorage(new IDBFactory());
  assert.equal(await readLocalIdentity(storage), null);
});
