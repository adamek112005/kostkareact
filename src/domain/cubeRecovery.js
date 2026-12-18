// All incoming serials (including 16-bit counters) share the 8-bit history
// window. A gap must never advance the timer over a missing movement.
export const RECOVERY_MS = 3500;
const RETRIES = [80, 260, 600, 1200, 2100, 2950];
export const distance = (serial, previous) => (serial - previous + 256) % 256;

export function clearRecovery(state) {
  const gap = state.gap;
  if (!gap) return;
  clearTimeout(gap.timer);
  clearTimeout(gap.expiry);
  state.gap = null;
  gap.finish();
}

export function resetMoveStream(state) {
  clearRecovery(state);
  clearTimeout(state.faceletsTimer);
  state.pendingMoves = new Map();
  state.deferredSnapshot = null;
  state.positions = [];
  state.serials = [];
  state.lastSerial = state.lastCubeTimestamp = null;
  state.lastMoveAt = 0;
}

// Only request the first hole. Aligned history replies can contain adjacent
// turns which have not happened yet from the timer's perspective.
function missingCount(state) {
  let nearest = 129;
  for (const serial of state.pendingMoves.keys()) nearest = Math.min(nearest, distance(serial, state.lastSerial));
  const snapshot = state.deferredSnapshot;
  if (snapshot) nearest = Math.min(nearest, distance(snapshot.serial, state.lastSerial) + 1);
  const start = (state.lastSerial + 1) & 255;
  return Math.min(16 - (start & 1), 256 - start, nearest - 1);
}

export function updateRecovery(state, record, onTimeout) {
  if (!state.pendingMoves.size && !state.deferredSnapshot) {
    if (state.gap) record('move_gap_resolved', { lastSerial: state.lastSerial, attempts: state.gap.attempts });
    clearRecovery(state);
    return;
  }
  if (state.gap) return;
  let finish;
  const settled = new Promise(resolve => { finish = resolve; });
  const gap = state.gap = { attempts: 0, requested: new Set(), settled, finish };
  const recover = () => {
    if (state.gap !== gap) return;
    const count = missingCount(state);
    const start = (state.lastSerial + 1) & 255;
    const link = state.connection;
    const delay = RETRIES[gap.attempts++];
    if (count > 0 && link?.requestHistory && !gap.busy) {
      for (let i = 0; i < count; i++) gap.requested.add(start + i);
      record('history_requested', { start, count, attempt: gap.attempts });
      gap.busy = true;
      Promise.resolve().then(() => {
        if (state.gap === gap && state.connection === link) return link.requestHistory(start, count);
      }).catch(() => record('history_failed')).finally(() => { gap.busy = false; });
    }
    if (delay === 1200 && link && state.phase !== 'running' && !state.deferredSnapshot) {
      void link.send('REQUEST_FACELETS', { reason: 'gap_recovery' }).catch(() => {});
    }
    if (gap.attempts < RETRIES.length) gap.timer = setTimeout(recover, RETRIES[gap.attempts] - delay);
  };
  gap.timer = setTimeout(recover, RETRIES[0]);
  gap.expiry = setTimeout(() => {
    if (state.gap !== gap) return;
    clearRecovery(state);
    onTimeout();
  }, RECOVERY_MS);
}

export function isPreMoveSnapshot(state, serial, facelets, now) {
  if (serial === null || serial !== state.lastSerial || facelets === state.facelets) return false;
  const last = state.positions?.at(-1);
  if (!last || last.serial !== serial || last.after !== state.facelets || now - last.received > 600) return false;
  // Only ignore a short-lived, known earlier position. A later conflicting
  // checkpoint for the same serial still requires explicit recovery.
  return state.positions.some(p => p.before === facelets && now - p.received <= 600);
}
