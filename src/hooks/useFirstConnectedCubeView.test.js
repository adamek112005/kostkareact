import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { useFirstConnectedCubeView } from './useFirstConnectedCubeView.js';

test('3D is selected only at the first successful connection, including after an app restart', async () => {
  const previous = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const values = new Map(), selections = [];
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const setView = value => selections.push(value);
  function Harness({ status }) { useFirstConnectedCubeView(status, setView, storage); return null; }
  let root;
  try {
    await act(() => { root = create(React.createElement(Harness, { status: 'disconnected' })); });
    assert.deepEqual(selections, []);
    await act(() => { root.update(React.createElement(Harness, { status: 'connected' })); });
    assert.deepEqual(selections, ['3D']);
    await act(() => { root.update(React.createElement(Harness, { status: 'disconnected' })); });
    await act(() => { root.update(React.createElement(Harness, { status: 'connected' })); });
    assert.deepEqual(selections, ['3D']);
    await act(() => { root.unmount(); });
    await act(() => { root = create(React.createElement(Harness, { status: 'connected' })); });
    assert.deepEqual(selections, ['3D']);
    await act(() => { root.unmount(); });
  } finally { globalThis.IS_REACT_ACT_ENVIRONMENT = previous; }
});

test('blocked storage still limits automatic 3D to once during the session', async () => {
  const previous = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const selections = [], storage = { getItem() { throw new Error('blocked'); } };
  const setView = value => selections.push(value);
  function Harness({ status }) { useFirstConnectedCubeView(status, setView, storage); return null; }
  let root;
  try {
    await act(() => { root = create(React.createElement(Harness, { status: 'connected' })); });
    await act(() => { root.update(React.createElement(Harness, { status: 'disconnected' })); });
    await act(() => { root.update(React.createElement(Harness, { status: 'connected' })); });
    assert.deepEqual(selections, ['3D']);
    await act(() => { root.unmount(); });
  } finally { globalThis.IS_REACT_ACT_ENVIRONMENT = previous; }
});
