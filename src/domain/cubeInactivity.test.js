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

test('activity resets the two-minute timer, then warning lasts 15 seconds', () => {
  const { clock, warnings, controller, expirations } = setup();
  clock.advance(119000);
  controller.activity();
  clock.advance(119999);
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
  clock.advance(120000);
  controller.activity();
  clock.advance(5000);
  controller.check();
  assert.equal(warnings.at(-1), 10);
  controller.confirm();
  assert.equal(warnings.at(-1), null);
  clock.advance(119999);
  assert.equal(expirations(), 0);
  clock.advance(1);
  assert.equal(warnings.at(-1), 15);
});

test('returning after the deadline disconnects even if the browser delayed timers', () => {
  const { clock, controller, expirations } = setup();
  clock.advance(120000);
  clock.jump(16000);
  controller.check();
  assert.equal(expirations(), 1);
  controller.confirm();
  assert.equal(expirations(), 1);
});

test('stopping cancels the warning and disconnect timers', () => {
  const { clock, warnings, controller, expirations } = setup();
  clock.advance(120000);
  controller.stop();
  clock.advance(160000);
  assert.deepEqual(warnings, [15]);
  assert.equal(expirations(), 0);
});
