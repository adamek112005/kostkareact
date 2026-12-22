import test from 'node:test';
import assert from 'node:assert/strict';
import { assignShortcut, createShortcutReader, normalizeShortcuts, shortcutAllowed } from './cubeShortcuts.js';
import { normalizePersonalization, applyThemePreset } from './personalization.js';
import { SOLVED_FACELETS, applyFaceletMove } from './cubeEngine.js';

function setup(config, position = SOLVED_FACELETS, dismissNotice) {
  const actions = [], prompts = [];
  const reader = createShortcutReader(config, value => prompts.push(value), action => actions.push(action), dismissNotice);
  let at = 0;
  function turn(sequence, gap = 150) {
    for (const move of sequence) {
      const before = position;
      position = applyFaceletMove(position, move);
      reader.push({ move, before, after:position, at:at += gap });
    }
  }
  return { turn, actions, prompts, cancel:reader.clear };
}

test('U4 dismisses one notice per gesture before using its normal assignment', () => {
  let visible = 2;
  const s = setup(undefined, SOLVED_FACELETS, () => {
    if (!visible) return false;
    visible--;
    return true;
  });
  s.turn(['U','U','U']);
  assert.equal(visible, 2);
  s.turn(['U']);
  assert.equal(visible, 1);
  s.turn(Array(4).fill("U'"));
  assert.equal(visible, 0);
  assert.deepEqual(s.actions, []);
  s.turn('UUUU');
  assert.deepEqual(s.actions, ['statistics']);
});

test('unassigned U4 can hide notices mid-scramble but confirmation takes priority', () => {
  let dismissed = 0;
  const s = setup({ statistics:null }, applyFaceletMove(SOLVED_FACELETS,'L'), () => ++dismissed === 1);
  s.turn('UUUUUUUU');
  assert.deepEqual(s.prompts, []);
  assert.deepEqual(s.actions, []);
  s.turn('RRRRUUUU');
  assert.deepEqual(s.actions, ['next']);
  assert.equal(dismissed, 2);
});

test('defaults, removed and disabled bindings, collision and profile fallback', () => {
  const app = setup();
  app.turn('DDDDRRRRLLLLUUUUFFFFBBBB');
  assert.deepEqual(app.actions, ['reset','next','previous','statistics','resetView']);
  const shortcuts = normalizeShortcuts({ reset:{gesture:'D3',enabled:true}, next:{gesture:'B4',enabled:true},
    previous:{gesture:'B4',enabled:true}, simulation:{gesture:'F4',enabled:false}, statistics:{gesture:null} });
  const changed = setup(shortcuts);
  changed.turn('DDDDRRRRLLLLUUUUFFFFBBBB');
  assert.deepEqual(changed.actions,['next']);
  const profile = normalizePersonalization(JSON.parse(JSON.stringify({shortcuts})));
  assert.deepEqual(applyThemePreset(profile,'ocean').shortcuts, shortcuts);
});

test('reassigning a shortcut clears its old action regardless of list order or switch state', () => {
  const original = normalizeShortcuts();
  const next = normalizeShortcuts(assignShortcut(original, 'solves', 'R4'));
  assert.deepEqual(next.next, {gesture:null, enabled:false});
  assert.deepEqual(next.solves, {gesture:'R4', enabled:true});
  assert.equal(original.next.gesture, 'R4');
  next.solves.enabled = false;
  const moved = normalizeShortcuts(assignShortcut(next, 'reset', 'R4'));
  assert.deepEqual(moved.solves, {gesture:null, enabled:false});
  assert.deepEqual(moved.reset, {gesture:'R4', enabled:true});
  assert.deepEqual(assignShortcut(moved, 'reset', null).reset, {gesture:null, enabled:false});
});

test('disconnect is opt-in, works in both directions and requires confirmation mid-scramble', () => {
  const defaults = normalizeShortcuts();
  assert.deepEqual(defaults.disconnect, {gesture:null, enabled:false});
  const config = assignShortcut(defaults, 'disconnect', 'B4');
  for (const move of ['B', "B'"]) {
    const home = setup(config);
    home.turn(Array(4).fill(move));
    assert.deepEqual(home.actions,['disconnect']);
    const mid = setup(config, applyFaceletMove(SOLVED_FACELETS,'L'));
    mid.turn(Array(4).fill(move));
    assert.deepEqual(mid.prompts,['disconnect']);
    assert.deepEqual(mid.actions,[]);
    mid.turn('UUUU');
    assert.deepEqual(mid.actions,['disconnect']);
  }
});

test('F4 resets the view in new and legacy profiles without overwriting custom bindings', () => {
  const prior = normalizeShortcuts({simulation:{gesture:'F4',enabled:true}});
  assert.deepEqual(prior, normalizeShortcuts());
  const custom = normalizeShortcuts({simulation:{gesture:'B4',enabled:true}, solves:{gesture:'F4',enabled:true}});
  assert.equal(custom.simulation.gesture,'B4');
  assert.equal(custom.solves.gesture,'F4');
  assert.equal(custom.resetView.enabled,false);
});

test('confirmation requires a fresh U4, never an interleaved or expired sequence', () => {
  const start = applyFaceletMove(SOLVED_FACELETS,'L');
  for (const reason of ['timeout','other','cancel','slow','confirm']) {
    const app = setup(undefined,start);
    app.turn('RRRR');
    assert.deepEqual(app.prompts,['next']);
    assert.deepEqual(app.actions,[]);
    if (reason === 'cancel') app.cancel();
    if (reason === 'other') app.turn('UUF');
    if (reason === 'timeout') app.turn('U',5100);
    if (reason === 'slow') app.turn('U');
    app.turn('UUU',reason === 'slow' ? 600 : 150);
    if (reason === 'confirm') app.turn('U');
    assert.deepEqual(app.actions,reason === 'confirm' ? ['next'] : []);
    assert.equal(app.prompts.at(-1),null);
  }
});

test('an uninterrupted U spin cannot confirm itself', () => {
  const app = setup(undefined, applyFaceletMove(SOLVED_FACELETS,'B'));
  app.turn('UUUUUUUU',100);
  assert.deepEqual(app.actions,[]);
  const paused = setup(undefined, applyFaceletMove(SOLVED_FACELETS,'B'));
  paused.turn('UUUU');
  paused.turn('UUUU',250);
  assert.deepEqual(paused.actions,['statistics']);
});

test('each assigned face accepts four identical quarter turns in either direction', () => {
  const config = assignShortcut(normalizeShortcuts(), 'solves', 'B4');
  for (const [action, { gesture }] of Object.entries(config)) {
    if (!gesture) continue;
    for (const suffix of ['', "'"]) {
      const app = setup(config);
      app.turn(Array(4).fill(gesture[0] + suffix));
      assert.deepEqual(app.actions,[action]);
    }
  }
});

test('inverse gestures allow confirmation in either direction but never mixed turns', () => {
  const start = applyFaceletMove(SOLVED_FACELETS,'L');
  for (const direction of ['U', "U'"]) {
    const app = setup(undefined,start);
    app.turn(Array(4).fill("R'"));
    assert.deepEqual(app.prompts,['next']);
    app.turn(Array(4).fill(direction));
    assert.deepEqual(app.actions,['next']);
  }
  const mixed = setup(undefined,start);
  mixed.turn('RRRR');
  mixed.turn(['U','U',"U'","U'"]);
  assert.deepEqual(mixed.actions,[]);
  assert.deepEqual(mixed.prompts,['next',null]);
  const spin = setup(undefined,start);
  spin.turn(Array(8).fill("U'"),100);
  assert.deepEqual(spin.actions,[]);
});

test('slow, mixed, interrupted and interleaved turns cannot fire shortcuts', () => {
  const app = setup();
  app.turn('DDDD',510);
  app.turn(["R'","R'",'R','R']);
  app.turn(['R2','R2','R2','R2']);
  app.turn('LL');
  app.cancel();
  app.turn('LLUFF');
  app.turn(['F2','F']);
  assert.deepEqual(app.actions,[]);
  assert.deepEqual(app.prompts,[]);
});

test('only a connected, synchronized cube before arming can use shortcuts', () => {
  const state = { phase:'scrambling', connection:{}, scramble:'F U', pendingMoves:new Map() };
  assert.ok(shortcutAllowed(state));
  for (const phase of ['idle','running','armed','correcting','postsolve-correcting','interrupted','saving','settling']) {
    assert.equal(shortcutAllowed({...state,phase}),false);
  }
  for (const key of ['gap','deferredSnapshot','resetting','pendingResult','needsReset','dataUncertain','generating']) {
    assert.equal(shortcutAllowed({...state,[key]:true}),false);
  }
});
