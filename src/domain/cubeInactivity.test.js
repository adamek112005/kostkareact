import test from 'node:test';
import assert from 'node:assert/strict';
import { createCubeInactivityController } from './cubeInactivity.js';

function fakeClock() {
  let time = 0, sequence = 0;
  const tasks = new Map();
  return {
    now: () => time,
    schedule: (callback, delay) => { const id = ++sequence; tasks.set(id, { at: time + delay, callback }); return id; },
    cancel: id => tasks.delete(id),
    jump: amount => { time += amount; },
    runDue() {
      for (;;) {
        const next = [...tasks.entries()].filter(([, task]) => task.at <= time).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        tasks.delete(next[0]);
        next[1].callback();
      }
    },
    advance(amount) {
      const end = time + amount;
      for (;;) {
        const next = [...tasks.entries()].filter(([, task]) => task.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        time = next[1].at;
        tasks.delete(next[0]);
        next[1].callback();
      }
      time = end;
    },
  };
}

function setup() {
  const clock = fakeClock(), warnings = [];
  let expires = 0;
  const controller = createCubeInactivityController({ ...clock, onWarning: value => warnings.push(value), onExpire: () => { expires++; } });
  controller.start();
  return { clock, warnings, controller, expirations: () => expires };
}

test('activity resets the five-minute timer, then warning lasts 15 seconds', () => {
  const { clock, warnings, controller, expirations } = setup();
  clock.advance(299000);
  controller.activity();
  clock.advance(299999);
  assert.deepEqual(warnings, []);
  clock.advance(1);
  assert.deepEqual(warnings, [15]);
  clock.advance(14999);
  assert.equal(expirations(), 0);
  clock.advance(1);
  assert.equal(expirations(), 1);
});

test('Yes restarts inactivity countdown; other activity does not dismiss warning', () => {
  const { clock, warnings, controller, expirations } = setup();
  clock.advance(300000);
  controller.activity();
  clock.advance(5000);
  controller.check();
  assert.equal(warnings.at(-1), 10);
  controller.confirm();
  assert.equal(warnings.at(-1), null);
  clock.advance(299999);
  assert.equal(expirations(), 0);
  clock.advance(1);
  assert.equal(warnings.at(-1), 15);
});

test('returning after the deadline disconnects even if the browser delayed timers', () => {
  const { clock, controller, expirations } = setup();
  clock.advance(300000);
  clock.jump(16000);
  controller.check();
  assert.equal(expirations(), 1);
  controller.confirm();
  assert.equal(expirations(), 1);
});

test('stopping cancels the warning and disconnect timers', () => {
  const { clock, warnings, controller, expirations } = setup();
  clock.advance(300000);
  controller.stop();
  clock.advance(160000);
  assert.deepEqual(warnings, [15]);
  assert.equal(expirations(), 0);
});

test('returning during the warning window shows only the remaining time', () => {
  const { clock, warnings, controller, expirations } = setup();
  clock.jump(310000);
  controller.check();
  assert.deepEqual(warnings, [5]);
  clock.advance(5000);
  assert.equal(expirations(), 1);
});

test('a delayed idle callback expires immediately if the entire deadline passed', () => {
  const { clock, warnings, expirations } = setup();
  clock.jump(316000);
  clock.runDue();
  assert.deepEqual(warnings, []);
  assert.equal(expirations(), 1);
});

test('activity after an overdue deadline cannot silently reset the timer', () => {
  const { clock, warnings, controller, expirations } = setup();
  clock.jump(301000);
  controller.activity();
  assert.deepEqual(warnings, [14]);
  clock.jump(15000);
  controller.activity();
  controller.check();
  assert.equal(expirations(), 1);
});

test('a backgrounded page disconnects at five minutes without an unseen warning', () => {
  const clock = fakeClock(), warnings = [];
  let expires = 0;
  const controller = createCubeInactivityController({ ...clock, isVisible: () => false, onWarning: value => warnings.push(value), onExpire: () => { expires++; } });
  controller.start();
  clock.advance(299999);
  assert.equal(expires, 0);
  clock.advance(1);
  assert.equal(expires, 1);
  assert.deepEqual(warnings, []);
});

test('hiding the page after the idle warning disconnects without waiting for an unseen countdown', () => {
  const clock = fakeClock();
  let visible = true, expires = 0;
  const controller = createCubeInactivityController({ ...clock, isVisible: () => visible, onWarning: () => {}, onExpire: () => { expires++; } });
  controller.start();
  clock.advance(300000);
  visible = false;
  controller.check();
  assert.equal(expires, 1);
});
