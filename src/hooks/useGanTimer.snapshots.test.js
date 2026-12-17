import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { create } from 'react-test-renderer';
import { useGanTimer } from './useGanTimer.js';
import { applyFaceletMove, SOLVED_FACELETS } from '../domain/cubeEngine.js';

async function setup({ resetGate, saveGate, generateScramble } = {}) {
  const originals = Object.fromEntries(['window', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'IS_REACT_ACT_ENVIRONMENT'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
  let time = 10000;
  const nativePerformance = globalThis.performance;
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: new Proxy(nativePerformance, { get(target, key) { if (key === 'now') return () => time; const value = Reflect.get(target, key, target); return typeof value === 'function' ? value.bind(target) : value; } }) });
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let latest, renderer, emit;
  const saves = [];
  const commands = [];
  const connect = async listener => { emit = listener; return { deviceName: 'Test', send: async type => { commands.push(type); if (type === 'REQUEST_RESET' && resetGate) await resetGate; }, close() {} }; };
  const generate = generateScramble || (async () => 'R U F');
  function Harness() { latest = useGanTimer(solve => { saves.push(solve); return saveGate; }, connect, generate); return null; }
  await act(async () => { renderer = create(React.createElement(Harness)); });
  await act(async () => { await latest.connect(); latest.reuseScramble('R U F'); });
  return {
    get timer() { return latest; }, saves, commands, advance: ms => { time += ms; },
    send: event => act(async () => { emit(event); await Promise.resolve(); }),
    async dispose() {
      await act(async () => renderer.unmount());
      for (const [key, descriptor] of Object.entries(originals)) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
      }
    },
  };
}
const facelets = (serial, position) => ({ type: 'FACELETS', serial, facelets: position });
const move = (serial, notation) => ({ type: 'MOVE', serial, move: notation, localTimestamp: performance.now(), cubeTimestamp: serial * 100 });

test('a late generated scramble does not overwrite a scramble selected by the user', async () => {
  let resolveGenerated;
  let calls = 0;
  const app = await setup({ generateScramble: () => ++calls === 1 ? Promise.resolve('R U F') : new Promise(resolve => { resolveGenerated = resolve; }) });
  try {
    let generation;
    await act(async () => { generation = app.timer.nextScramble(); });
    await act(async () => { app.timer.reuseScramble('L D'); });
    await act(async () => { resolveGenerated('B U'); await generation; });
    assert.equal(app.timer.scramble, 'L D');
    assert.equal(app.timer.generating, false);
  } finally { await app.dispose(); }
});

test('out-of-order snapshots wait for moves and old or invalid snapshots cannot rewind the cube', async () => {
  const app = await setup();
  try {
    await app.send(facelets(1, SOLVED_FACELETS));
    await app.send(move(2, 'R'));
    const afterR = applyFaceletMove(SOLVED_FACELETS, 'R');
    await app.send(facelets(1, SOLVED_FACELETS));
    await app.send(facelets(2, 'invalid'));
    assert.equal(app.timer.facelets, afterR);
    await app.send(move(3, 'U'));
    await app.send(move(4, 'F'));
    assert.equal(app.timer.phase, 'armed');
    app.advance(1000);
    await app.send(move(5, "F'"));
    await app.send(move(6, "U'"));
    await app.send(facelets(7, SOLVED_FACELETS));
    assert.equal(app.saves.length, 0);
    await app.send(move(7, "R'"));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 675)); });
    assert.equal(app.saves.length, 1);
    assert.equal(app.saves[0].moves.length, 3);
    assert.ok(Number.isFinite(Date.parse(app.saves[0].solvedAt)));
    assert.equal(Object.hasOwn(app.saves[0], 'timingMethod'), false);
    assert.equal(app.timer.facelets, SOLVED_FACELETS);
  } finally { await app.dispose(); }
});

test('a position sent just before its matching move is recognized as the previous state across serial rollover', async () => {
  const app = await setup();
  try {
    await app.send(facelets(251, SOLVED_FACELETS));
    await app.send(move(252, 'R')); await app.send(move(253, 'U')); await app.send(move(254, 'F'));
    app.advance(1000);
    await app.send(move(255, "F'"));
    const before = app.timer.facelets;
    await app.send(facelets(0, before));
    await app.send(move(0, "U'"));
    assert.equal(app.timer.phase, 'running');
    assert.equal(app.timer.facelets, applyFaceletMove(before, "U'"));
    assert.equal(app.timer.interrupted, undefined);
    await app.send(facelets(0, app.timer.facelets));
    assert.equal(app.timer.phase, 'running');
  } finally { await app.dispose(); }
});

test('moves made before one second must be undone and the wait starts again', async () => {
  const app = await setup();
  try {
    await app.send(facelets(1, SOLVED_FACELETS));
    await app.send(move(2, 'R')); await app.send(move(3, 'U')); await app.send(move(4, 'F'));
    app.advance(999);
    await app.send(move(5, 'R'));
    assert.equal(app.timer.phase, 'correcting');
    assert.deepEqual(app.timer.scrambleProgress.undo, ["R'"]);
    app.advance(2000);
    await app.send(move(6, "R'"));
    assert.equal(app.timer.phase, 'armed');
    app.advance(999);
    await app.send(move(7, 'L'));
    assert.equal(app.timer.phase, 'correcting');
    await app.send(move(8, "L'"));
    app.advance(1000);
    await app.send(move(9, "F'"));
    assert.equal(app.timer.phase, 'running');
  } finally { await app.dispose(); }
});

for (const [delay, penalized] of [[250, true], [500, true], [501, false]]) {
  test(`post-solve move after ${delay} ms ${penalized ? 'adds' : 'does not add'} +2 and must be undone`, async () => {
    const app = await setup();
    try {
      await app.send(facelets(1, SOLVED_FACELETS));
      await app.send(move(2, 'R')); await app.send(move(3, 'U')); await app.send(move(4, 'F'));
      app.advance(1000);
      await app.send(move(5, "F'")); app.advance(100);
      await app.send(move(6, "U'")); app.advance(100);
      await app.send(move(7, "R'"));
      assert.equal(app.timer.phase, 'settling');
      assert.ok(app.timer.pendingSolve);
      assert.equal(Boolean(app.timer.pendingSolve.plus2), false);
      app.advance(delay);
      await app.send(move(8, 'U'));
      assert.equal(Boolean(app.timer.pendingSolve.plus2), penalized);
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 675)); });
      assert.equal(app.saves.length, 1);
      assert.equal(Boolean(app.saves[0].plus2), penalized);
      assert.equal(app.timer.pendingSolve, null);
      assert.equal(app.saves[0].moves.length, 3);
      assert.equal(app.timer.phase, 'postsolve-correcting');
      assert.deepEqual(app.timer.scrambleProgress.undo, ["U'"]);
      await app.send(move(9, "U'"));
      assert.equal(app.timer.phase, 'scrambling');
    } finally { await app.dispose(); }
  });
}

test('a pending result remains visible until storage succeeds and is removed on failure', async () => {
  let rejectSave;
  const app = await setup({ saveGate: new Promise((_, reject) => { rejectSave = reject; }) });
  try {
    await app.send(facelets(1, SOLVED_FACELETS));
    await app.send(move(2, 'R')); await app.send(move(3, 'U')); await app.send(move(4, 'F'));
    app.advance(1000);
    await app.send(move(5, "F'")); app.advance(100);
    await app.send(move(6, "U'")); app.advance(100);
    await app.send(move(7, "R'"));
    const pendingId = app.timer.pendingSolve.id;
    const waiting = app.timer.waitForSave(pendingId);
    const rejected = assert.rejects(waiting, /storage unavailable/);
    assert.equal(app.saves.length, 0);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 675)); });
    assert.equal(app.saves.length, 1);
    assert.equal(app.timer.pendingSolve.id, pendingId);
    await act(async () => { rejectSave(new Error('storage unavailable')); await Promise.resolve(); });
    await rejected;
    assert.equal(app.timer.pendingSolve, null);
    assert.equal(app.timer.phase, 'interrupted');
    assert.match(app.timer.interrupted, /could not save/i);
  } finally { await app.dispose(); }
});

test('opening a result needs no save delay and edits can wait for the pending save', async () => {
  let release;
  const app = await setup({ saveGate: new Promise(resolve => { release = resolve; }) });
  try {
    await app.send(facelets(1, SOLVED_FACELETS));
    await app.send(move(2, 'R')); await app.send(move(3, 'U')); await app.send(move(4, 'F'));
    app.advance(1000);
    await app.send(move(5, "F'")); app.advance(100);
    await app.send(move(6, "U'")); app.advance(100);
    await app.send(move(7, "R'"));
    const id = app.timer.pendingSolve.id;
    let finished = false;
    const waiting = app.timer.waitForSave(id).then(() => { finished = true; });
    assert.equal(finished, false);
    app.advance(200); await app.send(move(8, 'U'));
    assert.equal(app.timer.pendingSolve.plus2, true);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 675)); });
    assert.equal(app.saves[0].plus2, true);
    assert.equal(finished, false);
    await act(async () => { release(); await waiting; });
    assert.equal(finished, true);
    assert.equal(app.timer.pendingSolve, null);
  } finally { await app.dispose(); }
});

test('a same-serial position disagreement interrupts a solve without saving invented moves', async () => {
  const app = await setup();
  try {
    await app.send(facelets(10, SOLVED_FACELETS));
    await app.send(move(11, 'R')); await app.send(move(12, 'U')); await app.send(move(13, 'F'));
    app.advance(1000);
    await app.send(move(14, "F'"));
    const actual = applyFaceletMove(app.timer.facelets, 'L');
    await app.send(facelets(14, actual));
    assert.equal(app.timer.phase, 'interrupted');
    assert.equal(app.timer.facelets, actual);
    assert.match(app.timer.interrupted, /cannot be verified/i);
    assert.equal(app.saves.length, 0);
  } finally { await app.dispose(); }
});

test('a device position can restore known scramble progress, but a derived snapshot cannot', async () => {
  const app = await setup();
  try {
    const afterR = applyFaceletMove(SOLVED_FACELETS, 'R');
    await app.send({ ...facelets(1, afterR), source: 'moves' });
    assert.equal(app.timer.facelets, SOLVED_FACELETS);
    await app.send(facelets(1, afterR));
    assert.equal(app.timer.facelets, afterR);
    assert.equal(app.timer.scrambleProgress.tokens[0].status, 'done');
    await app.send(move(2, 'U')); await app.send(move(3, 'F'));
    assert.equal(app.timer.phase, 'armed');
  } finally { await app.dispose(); }
});

test('an unknown starting position is shown but cannot start an unreliable scramble', async () => {
  const app = await setup();
  try {
    const otherPosition = applyFaceletMove(SOLVED_FACELETS, 'L');
    await app.send(facelets(1, otherPosition));
    assert.equal(app.timer.facelets, otherPosition);
    assert.match(app.timer.message, /solve the cube and press reset/i);
    await app.send(move(2, 'R'));
    assert.equal(app.timer.phase, 'scrambling');
    assert.equal(app.timer.scrambleProgress.tokens[0].status, 'current');
  } finally { await app.dispose(); }
});

test('reset preserves an active attempt until the user chooses what to do', async () => {
  const app = await setup();
  try {
    await app.send(facelets(20, SOLVED_FACELETS));
    await app.send(move(21, 'R')); await app.send(move(22, 'U')); await app.send(move(23, 'F'));
    app.advance(1000);
    await app.send(move(24, "F'"));
    await act(async () => { await app.timer.reset(); });
    assert.equal(app.timer.phase, 'interrupted');
    assert.equal(app.commands.includes('REQUEST_RESET'), false);
    await act(async () => { app.timer.resolveInterrupted(false); });
    await act(async () => { await app.timer.reset(); });
    assert.equal(app.timer.facelets, SOLVED_FACELETS);
    assert.equal(app.timer.phase, 'scrambling');
    assert.ok(app.commands.includes('REQUEST_RESET'));
  } finally { await app.dispose(); }
});

test('a move during reset keeps the cube blocked and does not apply an old snapshot', async () => {
  let release;
  const app = await setup({ resetGate: new Promise(resolve => { release = resolve; }) });
  try {
    await app.send(facelets(5, SOLVED_FACELETS));
    let resetting;
    await act(async () => { resetting = app.timer.reset(); });
    await app.send(move(6, 'R'));
    await app.send(facelets(5, SOLVED_FACELETS));
    await act(async () => { release(); await resetting; });
    assert.equal(app.timer.facelets, applyFaceletMove(SOLVED_FACELETS, 'R'));
    assert.match(app.timer.message, /moved during reset/i);
    await app.send(move(7, 'U'));
    assert.equal(app.timer.phase, 'scrambling');
  } finally { await app.dispose(); }
});

test('unrecovered position ahead of moves interrupts rather than saving a solve', async () => {
  const app = await setup();
  try {
    await app.send(facelets(1, SOLVED_FACELETS));
    await app.send(move(2, 'R')); await app.send(move(3, 'U')); await app.send(move(4, 'F'));
    app.advance(1000);
    await app.send(move(5, "F'"));
    const actual = applyFaceletMove(app.timer.facelets, 'L');
    await app.send(facelets(7, actual));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1550)); });
    assert.equal(app.timer.phase, 'interrupted');
    assert.equal(app.timer.facelets, actual);
    assert.equal(app.saves.length, 0);
    await app.send(move(6, 'U'));
    await app.send(move(7, 'L'));
    assert.equal(app.timer.facelets, actual, 'late moves already included in the checkpoint are ignored');
    await app.send(move(8, 'R'));
    assert.equal(app.timer.facelets, applyFaceletMove(actual, 'R'));
  } finally { await app.dispose(); }
});
