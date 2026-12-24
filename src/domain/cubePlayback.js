import { combineLiveTurns, planTurn } from './cubeAnimation.js';

// One clock for all three layers. Only the live view can catch up after a
// suspended WebView. The recorded moves and reconstruction are independent.
export function cubePlayback({ replay, settings, paint, speaking, schedule = requestAnimationFrame, cancel = cancelAnimationFrame }) {
  const queue = [];
  let turn, target, frame = null, previousTime, interval = 90, disposed = false;

  function reset(snapshot) {
    if (frame !== null) cancel(frame);
    frame = null;
    turn = previousTime = undefined;
    interval = 90;
    queue.length = 0;
    target = snapshot;
    paint(snapshot);
    speaking(false);
  }

  function enqueue(event) {
    if (disposed) return;
    if (!replay) {
      if (target != null && target !== event.before) reset(event.before);
      const gap = event.t - previousTime;
      if (gap > 5 && gap < 300) interval = interval * .65 + gap * .35;
      else if (gap >= 300) interval = 90;
      previousTime = event.t;
    }
    target = event.after;
    const pair = !replay && combineLiveTurns(queue.at(-1), event);
    if (pair) queue[queue.length - 1] = pair;
    else queue.push(event);
    if (!replay && queue.length > 64) queue.splice(0, queue.length - 8);
    if (frame === null) frame = schedule(tick);
  }

  function tick(now) {
    if (disposed) return;
    frame = null;
    let start = now;
    if (turn && now - turn.start >= turn.duration) {
      const finished = turn;
      // Carry fractional frames into the next live turn instead of adding
      // a full refresh interval of latency on each boundary.
      if (!replay) start = Math.max(now - 12, finished.start + finished.duration);
      turn = null;
      paint(finished.event.after);
      if (replay) settings().onTurnComplete?.();
      // The launch animation may synchronously enqueue its next step.
      if (disposed || frame !== null) return;
      if (!queue.length) { speaking(false); return; }
    }
    if (!turn) {
      const event = queue.shift();
      const duration = replay
        ? (Number.isFinite(event.durationMs) && event.durationMs > 0 ? event.durationMs : settings().replayDuration)
        : Math.max(34, Math.min(92, interval * .85) / (1 + queue.length * .45));
      turn = { event, plan:planTurn(event), start, duration };
      speaking(true);
    }
    const p = (now - turn.start) / turn.duration;
    paint(turn.event.before, turn.plan, p * p * (3 - 2 * p));
    frame = schedule(tick);
  }

  return {
    enqueue,
    sync(snapshot) {
      if (target === undefined || (!replay && snapshot !== target)) reset(snapshot);
    },
    dispose() {
      disposed = true;
      if (frame !== null) cancel(frame);
      queue.length = 0;
    },
  };
}
