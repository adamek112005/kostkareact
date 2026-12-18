import { setPosition } from '../domain/homePosition.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { create } from 'react-test-renderer';
import { IDBFactory } from 'fake-indexeddb';
import { useHomeEditor } from './useHomeEditor.js';
import { changeTile } from '../domain/homeLayout.js';
import { usePersonalization } from './usePersonalization.js';
import { applyThemePreset } from '../domain/personalization.js';

async function setup(auth) {
  const keys = ['window', 'document', 'localStorage', 'indexedDB', 'IS_REACT_ACT_ENVIRONMENT'];
  const original = Object.fromEntries(keys.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const values = new Map(), css = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) } });
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: new IDBFactory() });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { documentElement: { dataset: {}, style: { setProperty: (key, value) => css.set(key, value), removeProperty: key => css.delete(key) } } } });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { scrollTo() {}, addEventListener() {}, removeEventListener() {} } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let latest, editor, renderer;
  function Harness({ currentAuth }) { latest = usePersonalization(currentAuth); editor = useHomeEditor(latest, currentAuth.paused); return null; }
  await act(async () => { renderer = create(React.createElement(Harness, { currentAuth: auth })); });
  async function waitForBackground() {
    for (let attempts = 0; latest.backgroundLoading && attempts < 30; attempts++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 1)); });
    assert.equal(latest.backgroundLoading, false);
  }
  await waitForBackground();
  return { get editor() { return editor; }, get model() { return latest; }, values, css,
    rerender: async currentAuth => { await act(async () => { renderer.update(React.createElement(Harness, { currentAuth })); }); await waitForBackground(); },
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
    await act(async () => { app.model.update(p => ({ ...p, fontSize: 110, timer: { ...p.timer, size: 125, color: '#123456' }, chart: { ...p.chart, showPercent: true }, tiles: { ...p.tiles, colors: { ...p.tiles.colors, Best: '#abcdef' } } })); });
    await act(async () => { await app.model.save(); });
    assert.equal(JSON.parse(app.values.get('cube_personalization_v1:guest')).profile.fontSize, 110);
    assert.equal(JSON.parse(app.values.get('cube_personalization_v1:guest')).profile.tiles.colors.Best, '#abcdef');
    assert.equal(app.css.get('--personal-timer-color'), '#123456');
    assert.equal(app.css.get('--personal-chart-percent-display'), 'block');
    await act(async () => { app.model.reset(); });
    assert.equal(app.css.get('--personal-font-size'), '100%');
    await act(async () => { app.model.cancel(); });
    assert.equal(app.css.get('--personal-font-size'), '110%');
    assert.equal(app.model.profile.timer.size, 125);
  } finally { await app.dispose(); }
});

test('background preview can be cancelled or saved separately from other accounts', async () => {
  const app = await setup({ loading: false, user: null });
  try {
    const image = new Blob(['image'], { type: 'image/png' });
    await act(async () => { app.model.begin(); });
    await act(async () => { app.model.chooseBackground(image); });
    assert.equal(app.model.hasBackground, true);
    assert.match(app.css.get('--personal-background-image'), /linear-gradient\(.*url\("blob:/);
    await act(async () => { app.model.cancel(); });
    assert.equal(app.model.hasBackground, false);
    await act(async () => { app.model.begin(); app.model.chooseBackground(image); });
    await act(async () => { await app.model.save(); });
    assert.equal(app.model.hasBackground, true);
    await act(async () => { app.model.update(profile => applyThemePreset(profile, 'ocean')); });
    assert.equal(app.model.hasBackground, true);
    assert.equal(app.model.profile.backgroundMode, 'theme');
    assert.equal(app.css.has('--personal-background-image'), false);
    assert.match(app.css.get('--theme-background'), /ocean\.jpg/);
    await act(async () => { app.model.update(profile => ({ ...profile, backgroundMode: 'custom' })); });
    assert.match(app.css.get('--personal-background-image'), /url\("blob:/);
    await act(async () => { app.model.cancel(); });
    assert.equal(app.model.profile.backgroundMode, 'custom');
    await app.rerender({ loading: false, user: { id: 'alice', user_metadata: {} }, updatePersonalization: async () => {} });
    assert.equal(app.model.hasBackground, false);
    await app.rerender({ loading: false, user: null });
    assert.equal(app.model.hasBackground, true);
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
    await act(async () => { app.model.update(p => ({ ...p, fontSize: 105, theme: 'neon', neonVariant: 'green' })); });
    await act(async () => { await app.model.save(); });
    assert.equal(remote.fontSize, 105);
    assert.equal(remote.theme, 'neon');
    assert.equal(remote.neonVariant, 'green');
    assert.equal(JSON.parse(app.values.get('cube_personalization_v1:alice')).dirty, false);
    shouldFail = true;
    await act(async () => { app.model.update(p => ({ ...p, fontSize: 125 })); });
    await act(async () => { await app.model.save(); });
    const stored = JSON.parse(app.values.get('cube_personalization_v1:alice'));
    assert.equal(stored.profile.fontSize, 125);
    assert.equal(stored.dirty, true);
    assert.equal(app.model.needsSync, true);
    assert.equal(app.model.hasChanges, false);
    assert.match(app.model.message, /sync failed/i);
    await app.rerender({ loading: false, user: null });
    assert.notEqual(app.model.profile.fontSize, 125);
    await app.rerender(auth);
    assert.equal(app.model.profile.fontSize, 125);
    shouldFail = false;
    await act(async () => { await app.model.save(); });
    assert.equal(remote.fontSize, 125);
    assert.equal(remote.neonVariant, 'green');
    assert.equal(app.model.needsSync, false);
  } finally { await app.dispose(); }
});

test('direct editing preserves a previous draft, suspends for solving and commits one profile', async () => {
  const identity = { loading:false, user:null, localOnly:true };
  const app = await setup(identity);
  try {
    await act(async () => { app.model.begin(); app.model.update(p => applyThemePreset(p,'neon')); });
    await act(async () => app.editor.begin());
    assert.equal(app.editor.active,true);
    await act(async () => app.editor.change(changeTile(app.model.profile,'add')));
    await act(async () => app.editor.cancel());
    assert.equal(app.model.profile.theme,'neon');
    assert.equal(app.model.profile.tiles.order.length,4);
    await act(async () => app.editor.begin());
    await act(async () => app.editor.change(changeTile(app.model.profile,'add')));
    for (const radius of [10,15,20]) await act(async () => app.editor.change(p => ({
      ...p, home:{ ...p.home, items:{ scramble:{ radius } } },
    }), 'radius'));
    await act(async () => app.editor.undo());
    assert.equal(app.model.profile.home.items.scramble, undefined);
    assert.equal(app.model.profile.tiles.order.length,5);
    await act(async () => app.editor.change(p => setPosition(p, 'tile-extra1', {x:.15, y:130})));
    await act(async () => app.editor.setMoving(true));
    assert.equal(app.editor.item('tile-extra1')['data-free'],'tile-extra1');
    await app.rerender({ ...identity, paused:true });
    assert.equal(app.editor.handlers.onPointerDownCapture,undefined);
    assert.equal(app.editor.item('tile-extra1')['data-free'],undefined);
    assert.equal(app.editor.active,false);
    assert.equal(app.editor.handlers.onClickCapture,undefined);
    await app.rerender(identity);
    assert.equal(app.editor.active,true);
    await act(async () => app.editor.save());
    assert.equal(app.editor.active,false);
    const saved = JSON.parse(app.values.get('cube_personalization_v1:guest')).profile;
    assert.deepEqual(saved.home.positions['tile-extra1'], {x:.15, y:130});
    assert.equal(saved.tiles.metrics.extra1,'ao100');
    assert.equal(saved.theme,'neon');
  } finally { await app.dispose(); }
});

test('failed local save retains draft for retry without replacing the saved profile', async () => {
  const app = await setup({loading:false,user:null});
  try {
    await act(async () => app.model.begin());
    await act(async () => app.editor.begin());
    await act(async () => app.editor.change(changeTile(app.model.profile,'add')));
    globalThis.localStorage.setItem = () => { throw new Error('QuotaExceeded'); };
    await act(async () => app.editor.save());
    assert.equal(app.model.hasChanges, true);
    assert.equal(app.editor.active, true);
    await act(async () => app.editor.cancel());
    assert.equal(app.model.profile.tiles.order.length,4);
  } finally { await app.dispose(); }
});
test('texture shared with Settings survives save, undo and cancellation of the editor', async () => {
  const app = await setup({ loading:false, user:null, localOnly:true });
  try {
    await act(async () => { await app.model.setCubeTexture('glossy'); });
    assert.equal(app.model.profile.cubeTexture,'glossy');
    await act(async () => app.model.begin());
    await act(async () => app.editor.begin());
    const texture = cubeTexture => app.editor.change(p => ({...p, cubeTexture}));
    await act(async () => texture('carbon'));
    assert.equal(app.model.profile.cubeTexture,'carbon');
    await act(async () => app.editor.undo());
    assert.equal(app.model.profile.cubeTexture,'glossy');
    await act(async () => texture('classic'));
    await act(async () => app.editor.cancel());
    assert.equal(app.model.profile.cubeTexture,'glossy');
    await act(async () => app.editor.begin());
    await act(async () => texture('classic'));
    await act(async () => app.editor.save());
    assert.equal(JSON.parse(app.values.get('cube_personalization_v1:guest')).profile.cubeTexture,'classic');
  } finally { await app.dispose(); }
});

test('Move isolates undo, Cancel restores previous edits and Done keeps changes undoable', async () => {
  const app = await setup({loading:false,user:null,localOnly:true});
  try {
    await act(async () => app.model.begin());
    await act(async () => app.editor.begin());
    await act(async () => app.editor.change(p => changeTile(p,'add')));
    const before = app.model.profile;
    const resize = p => setPosition(p, 'tile-Best', {x:.15,y:130,scaleX:1.3,scaleY:.8});
    await act(async () => app.editor.setMoving(true));
    assert.equal(app.editor.canUndo,false);
    await act(async () => app.editor.change(resize));
    await act(async () => app.editor.change(p => setPosition(p,'menu',{x:.4,y:0})));
    await act(async () => app.editor.cancelMove());
    assert.equal(app.editor.moving,false);
    assert.deepEqual(app.model.profile,before);
    await act(async () => app.editor.setMoving(true));
    await act(async () => app.editor.change(resize));
    await act(async () => app.editor.setMoving(false));
    assert.equal(app.model.profile.home.positions['tile-Best'].scaleY,.8);
    await act(async () => app.editor.undo());
    assert.deepEqual(app.model.profile,before);
    await act(async () => app.editor.undo());
    assert.equal(app.model.profile.tiles.order.length,4);
  } finally { await app.dispose(); }
});
