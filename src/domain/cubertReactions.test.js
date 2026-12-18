import test from 'node:test';
import assert from 'node:assert/strict';
import { cubeMood, solveReaction } from './cubertReactions.js';

const history = [...[13, 14, 14, 15, 15, 16, 16, 12]].map((time, index) => ({ id: index, time }));
const current = (time, extra = {}) => ({ id: 'new', time, ...extra });

test('Cubert uses the final result and penalties for records, good times and DNF reactions', () => {
  assert.equal(solveReaction(current(11), history), 'excited');
  const brokenStreak = [{ id: 'dnf', time: 12, dnf: true }, ...history];
  assert.equal(solveReaction(current(11, { plus2: true }), brokenStreak), 'smile');
  assert.equal(solveReaction(current(11, { dnf: true }), history), 'sad');
  assert.equal(solveReaction(current(11), []), 'happy');
});

test('three good results in a row trigger sunglasses and a DNF breaks the streak', () => {
  const a = current(13);
  const previous = [{ id: 'p1', time: 12.5 }, { id: 'p2', time: 13 }, ...history];
  assert.equal(solveReaction(a, [a, ...previous]), 'cool');
  assert.equal(solveReaction(a, [{ ...previous[0], dnf: true }, ...previous.slice(1)]), 'smile');
});

test('status changes choose the matching face and manual solves can react offline', () => {
  assert.equal(cubeMood({ status: 'disconnected' }), 'happy');
  assert.equal(cubeMood({ status: 'disconnected', wasConnected: true, reaction: { mood: 'excited' } }), 'sleeping');
  assert.equal(cubeMood({ status: 'disconnected', reaction: { mood: 'sad', manual: true } }), 'sad');
  assert.equal(cubeMood({ status: 'connected', resting: true }), 'eye-roll');
  assert.equal(cubeMood({ status: 'connected', wrongScramble: true }), 'confused');
  assert.equal(cubeMood({ status: 'connected', phase: 'running', wrongScramble: true, resting: true }), 'happy');
});
