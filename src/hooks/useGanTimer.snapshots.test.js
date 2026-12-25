import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { create } from 'react-test-renderer';
import { createShortcutReader } from '../domain/cubeShortcuts.js';
import { useGanTimer } from './useGanTimer.js';
import { applyFaceletMove, SOLVED_FACELETS } from '../domain/cubeEngine.js';

async function setup({ startup, resetGate, saveGate, generateScramble, requestHistory, reconnectDeviceId } = {}) {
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
  const connect = async (listener,options) => { emit = listener; startup?.(listener,options); return { deviceName: 'Test', reconnectDeviceId, requestHistory, send: async type => { commands.push(type); if (type === 'REQUEST_RESET' && resetGate) await resetGate; }, close() {} }; };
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

async function performScramble(app, scramble) {
  await app.send(facelets(1, SOLVED_FACELETS));
  await act(async () => app.timer.reuseScramble(scramble));
  let serial = 1;
  for (const turn of scramble.split(' ')) {
    app.advance(100);
    await app.send(move(++serial, turn));
  }
  app.advance(1100);
  return serial;
}

test('a late ordinary scramble request cannot interrupt the running timer', async () => {
  let finish, calls = 0;
  const app = await setup({ generateScramble: () => ++calls === 1 ? Promise.resolve('R U F') : new Promise(resolve => { finish = resolve; }) });
  try {
    let n = await performScramble(app, 'R U F');
    let generation;
    await act(async () => { generation = app.timer.nextScramble(); });
    await app.send(move(++n, "F'"));
    await act(async () => { finish('B L F'); await generation; });
    assert.equal(app.timer.phase, 'running');
    assert.equal(app.timer.scramble, 'R U F');
    assert.equal(app.timer.generating, false);
    assert.ok(!app.timer.needsReset);
  } finally { await app.dispose(); }
});

for (const [scramble, turns, delay, ms] of [
  ['R', ["R'"], 100, 0],
  ['R U', ["U'", "R'"], 100, 100],
  ["R U U' F", ["F'", "R'"], 100, 100],
  ['R U F', ["F'", "U'", "R'"], 0, 200],
]) test('preserves moves and time quality for ' + scramble + ' with ' + delay + 'ms delivery intervals', async () => {
  const app = await setup();
  try {
    let n = await performScramble(app, scramble);
    for (const m of turns) {
      app.advance(delay);
      await app.send(move(++n, m));
    }
    const solve = app.timer.pendingSolve;
    assert.equal(app.timer.phase, 'settling');
    assert.deepEqual(solve.moves.map(m => m.m), turns);
    assert.equal(solve.ms, ms);
    assert.equal(!!solve.unverifiedTime, ms === 0 || !delay);
  } finally { await app.dispose(); }
});


test('shortcut reports preserve scramble progress and cannot fire during a solve or its penalty window', async () => {
  const app = await setup();
  try {
    let serial = 1;
    const actions = [], prompts = [];
    const reader = createShortcutReader(undefined, value => prompts.push(value), value => actions.push(value));
    app.timer.subscribeShortcuts(reader.push);
    const turns = async sequence => {
      for (const face of sequence) {
        app.advance(100);
        await app.send(move(++serial, face));
      }
    };
    await app.send(facelets(1, SOLVED_FACELETS));
    await turns('FFFF');
    assert.deepEqual(actions,['resetView']);
    await turns('R');
    const before = app.timer.facelets;
    await turns('DDDD');
    assert.deepEqual(prompts,['reset']);
    await turns('UUUU');
    assert.deepEqual(actions,['resetView','reset']);
    assert.equal(app.timer.facelets,before);
    await turns('UF');
    assert.equal(app.timer.phase,'armed');
    app.advance(1100);
    await turns('RRRR');
    assert.equal(app.timer.phase,'running');
    await turns(["F'","U'","R'"]);
    assert.equal(app.timer.phase,'settling');
    await turns('DDDD');
    assert.equal(app.timer.pendingSolve.plus2,true);
    assert.deepEqual(actions,['resetView','reset']);
    assert.deepEqual(prompts,['reset',null]);
    await act(async () => { await new Promise(resolve => setTimeout(resolve,675)); });
    assert.equal(app.saves[0].plus2,true);
    assert.deepEqual(app.saves[0].moves.map(m => m.m), ['R','R','R','R',"F'","U'","R'"]);
  } finally { await app.dispose(); }
});

test('a shortcut cannot replace a scramble after more turns or consume delayed events', async () => {
  let resolveGenerated;
  let calls = 0;
  const app = await setup({ generateScramble: () => ++calls === 1 ? Promise.resolve('R U F') : new Promise(resolve => { resolveGenerated = resolve; }) });
  try {
    await app.send(facelets(1, SOLVED_FACELETS));
    const actions = [];
    let generation;
    const reader = createShortcutReader(undefined, () => {}, action => {
      actions.push(action);
      generation = app.timer.nextScramble(true);
    });
    app.timer.subscribeShortcuts(reader.push);
    for (let serial = 2; serial <= 9; serial++) {
      app.advance(100);
      const event = move(serial,'R');
      if (serial === 4) event.localTimestamp -= 900;
      await app.send(event);
      if (serial === 5) {
        assert.deepEqual(actions,[]);
        reader.clear();
      }
    }
    assert.deepEqual(actions,['next']);
    assert.equal(app.timer.generating,true);
    await app.send(move(10,'R'));
    await act(async () => { resolveGenerated('B U'); await generation; });
    assert.equal(app.timer.scramble,'R U F');
    assert.equal(app.timer.generating,false);
    assert.equal(app.timer.facelets,applyFaceletMove(SOLVED_FACELETS,'R'));
  } finally { await app.dispose(); }
});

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
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 3600)); });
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

async function startFromRuf(app) {
  await app.send(facelets(251, SOLVED_FACELETS));
  for (const [i, token] of ['R', 'U', 'F'].entries()) await app.send(move(252 + i, token));
  app.advance(1100);
  await app.send(move(255, "F'"));
  app.advance(120);
}

test('a stale position arriving just after the move at rollover cannot rewind it', async () => {
  const app = await setup();
  try {
    await startFromRuf(app);
    const before = app.timer.facelets;
    await app.send(move(0, "U'"));
    app.advance(1);
    await app.send(facelets(0, before));
    assert.equal(app.timer.phase, 'running');
    assert.equal(app.timer.facelets, applyFaceletMove(before, "U'"));
    await app.send(facelets(0, app.timer.facelets));
    assert.equal(app.timer.phase, 'running');
  } finally { await app.dispose(); }
});

test('a gap can recover after 1550 ms and complete the solve once with exact order', async () => {
  const requests = [];
  const app = await setup({ requestHistory: async (...args) => requests.push(args) });
  try {
    await startFromRuf(app);
    const delayed = move(0, "U'");
    app.advance(130);
    await app.send(move(1, "R'"));
    await app.send(move(1, "R'"));
    app.advance(1550);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1550)); });
    assert.equal(requests[0][0], 0);
    assert.ok(requests.length <= 5);
    assert.deepEqual(app.commands, [], 'history retries must not also request the position during a solve');
    await app.send(delayed);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
    assert.equal(app.saves.length, 1);
    assert.deepEqual(app.saves[0].moves.map(x => x.m), ["F'", "U'", "R'"]);
    assert.equal(app.saves[0].ms, 250);
    assert.equal(app.timer.status, 'connected');
  } finally { await app.dispose(); }
});

test('queued live turns win over history, padded history cannot invent a turn', async () => {
  const app = await setup({ requestHistory: async () => {} });
  try {
    await startFromRuf(app);
    await app.send(move(1, "R'"));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 110)); });
    const history = serial => ({ type: 'MOVE', serial, move: "U'", localTimestamp: null, cubeTimestamp: null, fromHistory: true });
    await app.send(history(1));
    await app.send(history(0));
    await app.send(history(2));
    assert.equal(app.timer.phase, 'settling');
    assert.equal(app.timer.facelets, SOLVED_FACELETS);
    assert.deepEqual(app.timer.pendingSolve.moves.map(x => x.m), ["F'", "U'", "R'"]);
    assert.ok(app.timer.pendingSolve.moves[1].approximate);
    assert.ok(!app.timer.pendingSolve.plus2);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 670)); });
  } finally { await app.dispose(); }
});

test('a late live copy restores a clock after history without repeating the turn or changing the raw storage format', async () => {
  const app = await setup({ requestHistory: async () => {} });
  try {
    await act(async () => app.timer.reuseScramble('R U F L'));
    await app.send(facelets(5, SOLVED_FACELETS));
    for (const [i, token] of ['R', 'U', 'F', 'L'].entries()) await app.send(move(6 + i, token));
    app.advance(1100);
    await app.send({ ...move(10, "L'"), cubeTimestamp: 1000 });
    app.advance(600);
    await app.send({ ...move(12, "U'"), cubeTimestamp: 1600 });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 110)); });
    await app.send({ type: 'MOVE', serial: 11, move: "F'", fromHistory: true });
    app.advance(300);
    await app.send({ ...move(13, "R'"), cubeTimestamp: 1900 });
    assert.equal(app.timer.pendingSolve.moves[1].approximate, true);
    await app.send({ ...move(11, "F'"), cubeTimestamp: 1200 });
    assert.equal(app.timer.facelets, SOLVED_FACELETS);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 675)); });
    assert.equal(app.saves.length, 1);
    assert.deepEqual(app.saves[0].moves.map(m => m.t), [0, 200, 600, 900]);
    assert.equal(app.saves[0].moves[1].approximate, undefined);
    assert.equal(app.saves[0].moves[1].serial, undefined);
    assert.equal(app.timer.getDiagnostics().summary.restoredClocks, 1);
  } finally { await app.dispose(); }
});

test('an extra turn received before the finishing turn is still a penalty, not part of the solve', async () => {
  const app = await setup();
  try {
    await startFromRuf(app);
    await app.send(move(0, "U'"));
    app.advance(100);
    const final = move(1, "R'");
    app.advance(200);
    await app.send(move(2, 'U'));
    await app.send(final);
    assert.equal(app.timer.phase, 'settling');
    assert.equal(app.timer.pendingSolve.plus2, true);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 675)); });
    assert.equal(app.saves.length, 1);
    assert.equal(app.saves[0].plus2, true);
    assert.equal(app.saves[0].ms, 220);
    assert.deepEqual(app.saves[0].moves.map(x => x.m), ["F'", "U'", "R'"]);
    assert.deepEqual(app.timer.scrambleProgress.undo, ["U'"]);
  } finally { await app.dispose(); }
});

test('a pause sends no command and an unsolicited checkpoint can still recover the final turn', async () => {
  const requests = [];
  const app = await setup({ requestHistory: async (...args) => requests.push(args) });
  try {
    await startFromRuf(app);
    await app.send(move(0, "U'"));
    app.advance(1500);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1540)); });
    assert.deepEqual(app.commands, []);
    assert.deepEqual(requests, []);
    await app.send(facelets(1, SOLVED_FACELETS));
    app.advance(100);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 110)); });
    assert.deepEqual(requests, [[1, 1]]);
    await app.send({ type: 'MOVE', serial: 1, move: "R'", fromHistory: true });
    assert.equal(app.timer.pendingSolve.ms, 1620);
    assert.equal(app.timer.pendingSolve.moves.at(-1).approximate, true);
    assert.equal(app.timer.pendingSolve.timingApproximate, true);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 670)); });
    assert.equal(app.saves.length, 1);
  } finally { await app.dispose(); }
});

test('a successful native reconnect cannot resume or validate a solve after a timeout', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { visibilityState: 'visible' } });
  const app = await setup({ reconnectDeviceId: 'original', requestHistory: async () => {} });
  try {
    await startFromRuf(app);
    await act(async () => { t.mock.timers.tick(2323); });
    assert.deepEqual(app.commands, []);
    await app.send({ type: 'DISCONNECT', reason: 'bluetooth' });
    assert.equal(app.timer.phase, 'interrupted');
    await act(async () => { t.mock.timers.tick(1000); });
    assert.equal(app.timer.status, 'connected');
    await app.send(facelets(2, SOLVED_FACELETS));
    assert.equal(app.timer.phase, 'interrupted');
    assert.equal(app.saves.length, 0);
    await act(async () => app.timer.resolveInterrupted(true));
    assert.equal(app.saves.length, 1);
    assert.equal(app.saves[0].dnf, true);
  } finally {
    await app.dispose();
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  }
});

test('disconnecting while waiting for history cancels retries and immediately offers DNF or discard', async () => {
  const requests = [];
  const app = await setup({ requestHistory: async (...args) => requests.push(args) });
  try {
    await startFromRuf(app);
    await app.send(move(1, "R'"));
    await act(async () => app.timer.disconnect());
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 110)); });
    assert.equal(requests.length, 0);
    assert.equal(app.timer.phase, 'interrupted');
    assert.equal(app.timer.status, 'disconnected');
    await app.send(move(0, "U'"));
    assert.equal(app.saves.length, 0);
    await act(async () => app.timer.resolveInterrupted(true));
    assert.equal(app.saves.length, 1);
    assert.equal(app.saves[0].dnf, true);
  } finally { await app.dispose(); }
});

test('an unrecoverable move gap never leaves the timer running, even without a checkpoint', async () => {
  const app = await setup();
  try {
    await startFromRuf(app);
    await app.send(move(1, "R'"));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 3600)); });
    assert.equal(app.timer.phase, 'interrupted');
    assert.equal(app.timer.status, 'connected');
    assert.equal(app.saves.length, 0);
    await act(async () => app.timer.resolveInterrupted(false));
    await act(async () => app.timer.reset());
    assert.equal(app.timer.phase, 'scrambling');
  } finally { await app.dispose(); }
});

test('reconnect restores an exact scramble prefix and accepts the next move immediately',async()=>{
  const app=await setup({startup:(_,options)=>options.onSynchronizing()});
  try {
    assert.equal(app.timer.syncing,true);
    await app.send({...facelets(0,SOLVED_FACELETS),source:'moves'});
    assert.equal(app.timer.syncing,true);
    await app.send(facelets(0,SOLVED_FACELETS));
    assert.equal(app.timer.syncing,false);
    await app.send(move(1,'R'));
    await app.send({type:'DISCONNECT'});
    await act(async()=>app.timer.connect());
    await app.send(facelets(12,applyFaceletMove(SOLVED_FACELETS,'R')));
    assert.equal(app.timer.needsReset,false);
    await app.send(move(13,'U'));
    await app.send(move(14,'F'));
    assert.equal(app.timer.phase,'armed');
    assert.equal(app.saves.length,0);
  } finally {await app.dispose();}
});

test('first shortcut can start during setup without applying any turn twice',async()=>{
  let early=false;
  const app=await setup({startup:(send,options)=>{
    options.onSynchronizing();
    send(facelets(0,SOLVED_FACELETS));
    if(early) for(let i=1;i<=3;i++) send(move(i,'F'));
  }});
  try {
    const actions=[];
    app.timer.subscribeShortcuts(createShortcutReader(undefined,()=>{},a=>actions.push(a)).push);
    await app.send({type:'DISCONNECT'});
    early=true;
    await act(async()=>app.timer.connect());
    await app.send(move(4,'F'));
    assert.deepEqual(actions,['resetView']);
    assert.equal(app.timer.facelets,SOLVED_FACELETS);
  } finally {await app.dispose();}
});

test('unverified position allows only a live reset gesture followed by U4',async()=>{
  const app=await setup({startup:(_,options)=>options.onSynchronizing()});
  try {
    let serial=0;
    const actions=[],prompts=[];
    const reader=createShortcutReader(undefined,a=>prompts.push(a),a=>actions.push(a));
    app.timer.subscribeShortcuts(reader.push);
    async function turns(seq){for(const m of seq){app.advance(90);await app.send(move(++serial,m));}}
    await turns('FFFF');
    assert.ok(app.timer.getDiagnostics().entries.some(e=>e.type==='shortcut_rejected'&&e.reason==='synchronizing'));
    await app.send({type:'POSITION_MISSING'});
    await turns('RRRRDDDD');
    assert.deepEqual(actions,[]);
    assert.deepEqual(prompts,['reset']);
    await turns('UUUU');
    assert.deepEqual(actions,['reset']);
    await app.send(facelets(serial,SOLVED_FACELETS));
    await turns('FFFF');
    assert.deepEqual(actions,['reset','resetView']);
  } finally {await app.dispose();}
});
