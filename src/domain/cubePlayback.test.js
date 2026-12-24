import test from 'node:test';
import assert from 'node:assert/strict';
import { cubePlayback } from './cubePlayback.js';
import { applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';
import { replayEvent } from './cubeAnimation.js';

function simulation(replay = false, onTurnComplete) {
  const frames = new Map(), paints = [];
  let id = 0, time = 0;
  const player = cubePlayback({
    replay, settings:() => ({ replayDuration:155, onTurnComplete }),
    schedule(fn) { frames.set(++id,fn); return id; },
    cancel(key) { frames.delete(key); },
    paint(snapshot,plan,p) { paints.push({snapshot,plan,p}); },
    speaking() {},
  });
  player.sync(SOLVED_FACELETS);
  function tick() {
    assert.equal(frames.size,1);
    const [[key,fn]] = frames;
    frames.delete(key);
    fn(time);
    time += 1000/60;
  }
  function drain() {
    while (frames.size) { assert.ok(time < 15000); tick(); }
  }
  return { player, tick, drain, paints, frames };
}

test('live bursts keep all intermediate turns and converge on the final snapshot', () => {
  const {player,paints,tick,drain} = simulation();
  let before = SOLVED_FACELETS;
  const expected = [];
  for (let i=0; i<48; i++) {
    const move = ['R','U','M','E','S','F2','Rw',"B'"][i%8];
    const after = applyFaceletMove(before,move);
    player.enqueue({move,before,after,t:i*12});
    player.sync(after);
    expected.push(after);
    before = after;
    if (i%8 === 7) for (let j=0; j<6; j++) tick();
  }
  drain();
  assert.deepEqual(paints.filter(x => !x.plan).slice(1).map(x => x.snapshot),expected);
  assert.equal(new Set(paints.filter(x => x.p>0 && x.p<1).map(x => x.plan)).size,48);
});

test('authoritative reset and unmount cancel active and queued turns', () => {
  const {player,frames,paints,tick} = simulation();
  const event = {move:'R',before:SOLVED_FACELETS,after:applyFaceletMove(SOLVED_FACELETS,'R')};
  player.enqueue(event);
  tick();
  player.enqueue({move:'U',before:event.after,after:applyFaceletMove(event.after,'U')});
  player.sync(SOLVED_FACELETS);
  assert.equal(frames.size,0);
  assert.equal(paints.at(-1).snapshot,SOLVED_FACELETS);
  assert.equal(paints.at(-1).plan,undefined);
  player.enqueue(event);
  tick();
  player.dispose();
  assert.equal(frames.size,0);
});

test('replay accepts synchronous next steps and reverses a slice exactly once', () => {
  const step = {label:'M2', physicalMoves:['M','M'],before:SOLVED_FACELETS,after:applyFaceletMove(SOLVED_FACELETS,'M2')};
  let calls = 0;
  const {player,paints,drain} = simulation(true, () => {
    if (++calls === 1) player.enqueue(replayEvent(step,155,true));
  });
  player.enqueue(replayEvent(step,155));
  player.sync(step.after);
  drain();
  assert.equal(calls,2);
  assert.deepEqual(paints.filter(x => x.p === 0).map(x => x.plan.angles[1]),[-180,180]);
  assert.equal(paints.at(-1).snapshot,SOLVED_FACELETS);
});
