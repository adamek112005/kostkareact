import { SCRAMBLE_WAIT_MS } from './cubeTiming.js';

// Convert the library's host and cube timestamps into the timer's monotonic clock.
// A recovered event can lack a host timestamp; its cube-clock delta is an estimate.
export function usableLocalTimestamp(value, receivedAt) {
  return Number.isFinite(value) && value >= 0 && value <= receivedAt + 1000 && value >= receivedAt - 60000
    ? Math.min(receivedAt, value) : null;
}

export function moveEventTime(event, receivedAt, previousAt, previousCubeTime) {
  const last = Number.isFinite(previousAt) ? previousAt : 0;
  const cubeTime = Number.isFinite(event.cubeTimestamp) ? event.cubeTimestamp : null;
  const local = usableLocalTimestamp(event.localTimestamp, receivedAt);
  const recovered = local === null;
  let at = receivedAt;
  if (recovered && cubeTime !== null && Number.isFinite(previousCubeTime)) {
    const delta = cubeTime - previousCubeTime;
    if (delta >= 0 && delta <= 30000 && last > 0) at = Math.min(receivedAt, last + delta);
  } else if (!recovered) at = local;
  return { at: Math.max(last, at), cubeTime, approximate: recovered || at < last };
}

// A history reply can arrive well after a newer live turn or checkpoint.
// Bound it by the earliest known later event, not the history read time.
export function queuedMoveTime(item, state) {
  const last = state.lastMoveAt;
  const timing = moveEventTime(item, item.at, last, state.lastCubeTimestamp);
  if (item.serial === null || !last) return timing;
  if (item.recovered && state.deferredSnapshot?.serial === item.serial) {
    timing.at = Math.max(last, Math.min(timing.at, state.deferredSnapshot.receivedAt));
  }
  if (!state.pendingMoves.size) return timing;
  for (let offset = 1; offset <= 128; offset++) {
    const next = state.pendingMoves.get((item.serial + offset) & 255);
    if (!Number.isFinite(next?.localTimestamp)) continue;
    const end = Math.max(last, next.localTimestamp);
    if (!item.recovered && timing.at < end) break;
    const delta = Number.isFinite(next.cubeTimestamp) && timing.cubeTime !== null
      ? next.cubeTimestamp - timing.cubeTime : null;
    if (delta !== null && delta >= 0 && delta <= end - last) {
      timing.at = end - delta;
    } else {
      // Do not distribute a long pre-solve inspection over missing turns.
      const start = state.phase === 'armed' ? Math.min(end, last + SCRAMBLE_WAIT_MS) : last;
      timing.at = start + (end - start) / (offset + 1);
    }
    timing.approximate = true;
    break;
  }
  return timing;
}

// Late live copies of a history turn may restore its hardware clock. Only
// repair the transient recording; never apply a duplicate to the cube.
export function restoreRecoveredClock(moves, item) {
  if (item.recovered || !Number.isFinite(item.cubeTimestamp)) return false;
  const i = moves.findLastIndex(move => move.serial === item.serial);
  const move = moves[i];
  if (!move?.approximate || move.m !== item.move || Number.isFinite(move.cubeTimestamp)) return false;
  const before = moves[i - 1], after = moves[i + 1];
  if (Number.isFinite(before?.cubeTimestamp) && item.cubeTimestamp < before.cubeTimestamp) return false;
  if (Number.isFinite(after?.cubeTimestamp) && item.cubeTimestamp > after.cubeTimestamp) return false;
  move.cubeTimestamp = item.cubeTimestamp;
  // A delayed receipt is not a valid additional anchor for linear fitting.
  if (Number.isFinite(before?.cubeTimestamp) && Number.isFinite(after?.cubeTimestamp) && after.cubeTimestamp > before.cubeTimestamp) {
    const fraction = (item.cubeTimestamp - before.cubeTimestamp) / (after.cubeTimestamp - before.cubeTimestamp);
    move.t = Math.round(before.t + fraction * (after.t - before.t));
  }
  return true;
}
