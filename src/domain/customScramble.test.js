import test from 'node:test';
import assert from 'node:assert/strict';
import { SOLVED_FACELETS, applyFaceletMove } from './cubeEngine.js';
import { parseCustomScramble, checkCustomStart } from './customScramble.js';
import { advanceScrambleTracker, createScrambleTracker, describeScramble } from './scramble.js';

test('typed scramble preserves wide and slice moves through tracking', () => {
  const {scramble,target} = parseCustomScramble("  U3 Rw F2 L’\n M E2 S' ");
  assert.equal(scramble,"U' r F2 L' M E2 S'");
  let state = SOLVED_FACELETS, tracker = createScrambleTracker(scramble);
  for (const move of scramble.split(' ')) {
    assert.equal(describeScramble(tracker).complete,false);
    state = applyFaceletMove(state,move);
    tracker = advanceScrambleTracker(tracker,move,state);
    assert.equal(describeScramble(tracker).wrong,false);
  }
  assert.equal(describeScramble(tracker).complete,true);
  assert.equal(state,target);
});

test('rejects empty, invalid, solved and oversized scrambles', () => {
  for (const input of [' ', "U R Q", "F F'", "R L' M'",'U '.repeat(201)]) {
    assert.ok(parseCustomScramble(input).error,input);
  }
});

test('follow starts from solved and cannot confirm while position is uncertain', () => {
  const s = {phase:'scrambling',connection:{},pendingMoves:new Map(),facelets:SOLVED_FACELETS};
  assert.equal(checkCustomStart(s,true),null);
  const turned = {...s,facelets:applyFaceletMove(s.facelets,'R')};
  assert.ok(checkCustomStart(turned,true));
  assert.equal(checkCustomStart({...turned,followMoves:['R']},true),null);
  for (const flag of ['gap','needsReset','syncing','deferredSnapshot','resetting','dataUncertain','pendingResult']) {
    assert.ok(checkCustomStart({...turned,followMoves:['R'],[flag]:true},true),flag);
  }
  assert.ok(checkCustomStart({...s,phase:'running'},true));
  assert.equal(checkCustomStart({...s,connection:null},false),null);
});
