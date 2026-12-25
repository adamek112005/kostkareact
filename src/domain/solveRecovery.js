import { applyFaceletMove } from './cubeEngine.js';
import { normalizeCubeEventMove } from './cubeEventMove.js';
import { cubeSerial } from './cubeSerial.js';
import { isValidCubeSnapshot } from './cubeSnapshot.js';
import { usableLocalTimestamp } from './cubeMoveTime.js';
import { clearRecovery, distance, updateRecovery } from './cubeRecovery.js';

// A position alone can't identify turns. Keep a separate, bounded stream until
// the replay from the last good position agrees with the reconnected cube.
export const REJOIN_MS = 15000;
const MAX_TURNS = 64;

export function stopRecovery(state) {
  const r = state.rejoin;
  if (!r) return;
  r.closed = true;
  clearTimeout(r.expiry);
  clearRecovery(r);
  state.rejoin = null;
}

export function startRecovery(state, onFailure) {
  const link = state.connection;
  const device = link?.deviceId || link?.reconnectDeviceId;
  if (!device || state.lastSerial == null || state.needsReset || state.dataUncertain ||
      !state.moves.length || link.generation === 1) return;
  const r = state.rejoin = {
    device, auto: !!link.reconnectDeviceId, generation: link.generation,
    base: state.lastSerial, lastSerial: state.lastSerial, position: state.facelets,
    lastAt: state.lastMoveAt, clock: state.lastCubeTimestamp, turns: new Map(),
    pendingMoves: new Map(), checkpoints: new Map(), failed: onFailure,
    started: performance.now(), wall: Date.now(), queued: [],
  };
  // A later turn may already be waiting behind a pre-disconnect hole.
  for (const [serial, item] of state.pendingMoves) {
    r.turns.set(distance(serial, r.base), item);
    r.pendingMoves.set(serial, item);
  }
  r.expiry = setTimeout(() => onFailure(r, 'timeout'), REJOIN_MS);
  return r;
}

// Prefer exact host timestamps to arrival times of history responses.
// Missing timestamps are bounded by measured turns and checkpoint receipts.
// They remain marked approximate even when the sequence is proven.
function timeTurns(r) {
  let prev = r.lastAt;
  const rows = [...r.turns.entries()].sort(([a],[b]) => a-b).map(([,row]) => ({...row}));
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    let end = Infinity, slots = 1;
    for (let j = i; j < rows.length; j++) {
      const bound = Math.min(rows[j].localTimestamp ?? Infinity, r.checkpoints.get(j+1)?.at ?? Infinity);
      if (bound < end) { end = bound; slots = j-i+1; }
    }
    const exact = Number.isFinite(row.localTimestamp) && row.localTimestamp >= prev;
    // Gen2 may include measured intervals for bundled turns. Anchor to the
    // next live turn of this link only. Never extrapolate across a restart.
    let at = exact ? row.localTimestamp : prev + (Math.max(prev, Math.min(end, row.at)) - prev) / slots;
    if (!exact && Number.isFinite(row.cubeTimestamp)) {
      const anchor = rows.slice(i+1).find(m => Number.isFinite(m.localTimestamp));
      if (anchor && Number.isFinite(anchor.cubeTimestamp) && Math.abs(anchor.at - row.at) < 10) {
        const delta = anchor.cubeTimestamp - row.cubeTimestamp;
        const measured = anchor.localTimestamp - delta;
        if (delta >= 0 && measured >= prev && measured <= end) at = measured;
      }
    }
    row.timing = { at, cubeTime: row.cubeTimestamp ?? null, approximate: !exact };
    prev = at;
  }
  return rows;
}

export function collectRecovery(r, event, now, record) {
  const fail = reason => r.failed(r, reason);
  if (now - r.started >= REJOIN_MS) return fail('timeout');
  if (event.type === 'POSITION_MISSING') return fail('no_position');
  const serial = cubeSerial(event.serial);
  if (event.type === 'FACELETS') {
    if (event.source === 'moves' || !isValidCubeSnapshot(event.facelets)) return;
    if (serial === null) return fail('no_counter');
    const offset = distance(serial, r.base);
    if (offset > MAX_TURNS) return fail('counter_out_of_range');
    // Firmware sometimes announces the next counter with the old position.
    if (offset === 1 && event.facelets === r.position) {
      record('rejoin_waiting_position', { serial });
      return;
    }
    const previous = r.checkpoints.get(offset);
    if (previous && previous.facelets !== event.facelets) return fail('conflicting_positions');
    if (!previous) r.checkpoints.set(offset, { serial, facelets: event.facelets, at: now });
  } else if (event.type === 'MOVE') {
    if (serial === null) return fail('no_counter');
    const offset = distance(serial, r.base);
    if (event.fromHistory && !r.gap?.requested.has(serial)) return;
    if (!offset || offset > 128) return; // duplicate or stale notification
    if (offset > MAX_TURNS) return fail('counter_out_of_range');
    const move = normalizeCubeEventMove(event.move || event.latestAlgLeaf?.toString());
    if (!move) return fail('unknown_move');
    const localTimestamp = event.fromHistory ? null : usableLocalTimestamp(event.localTimestamp, now);
    const old = r.turns.get(offset);
    if (old && old.move !== move) return fail('conflicting_moves');
    if (old && (old.localTimestamp != null || localTimestamp === null)) return;
    const item = { serial, move, at: now, recovered: localTimestamp === null, localTimestamp,
      cubeTimestamp: Number.isFinite(event.cubeTimestamp) ? event.cubeTimestamp : null };
    if (!r.observedClock && Number.isFinite(item.cubeTimestamp)) {
      r.observedClock = true;
      record('rejoin_clock_sample', { previous: r.clock, current: item.cubeTimestamp,
        serial, regressed: Number.isFinite(r.clock) && r.clock > item.cubeTimestamp });
    }
    r.turns.set(offset, item);
    if (offset > distance(r.lastSerial, r.base)) r.pendingMoves.set(serial, item);
  } else return;
  if (!r.checkpoints.size) return;
  const through = Math.max(...r.checkpoints.keys());
  while (r.pendingMoves.has((r.lastSerial + 1) & 255)) {
    r.lastSerial = (r.lastSerial + 1) & 255;
    r.pendingMoves.delete(r.lastSerial);
  }
  const prefix = distance(r.lastSerial, r.base);
  r.deferredSnapshot = prefix < through ? r.checkpoints.get(through) : null;
  if (r.pendingMoves.size || r.deferredSnapshot) {
    if (!r.connection.requestHistory && !r.gap) record('rejoin_waiting_live');
    updateRecovery(r, record, () => fail('missing_moves'));
    return;
  }
  if (prefix > MAX_TURNS || prefix !== r.turns.size) return fail('invalid_sequence');
  // A later hole can open while reading the original gap. Never use an
  // earlier checkpoint as proof of the additional history-only turns.
  if ([...r.turns].some(([i, item]) => i > through && item.recovered)) {
    clearRecovery(r);
    if (!r.refreshPending) {
      r.refreshPending = true;
      record('rejoin_waiting_position', { serial: r.lastSerial });
      Promise.resolve().then(() => {
        if (!r.closed) return r.connection.send('REQUEST_FACELETS', { reason:'rejoin_verify' });
      }).catch(() => record('rejoin_refresh_failed'));
    }
    return;
  }
  let position = r.position;
  for (let i = 0; i <= prefix; i++) {
    if (i) position = applyFaceletMove(position, r.turns.get(i).move);
    const checkpoint = r.checkpoints.get(i);
    if (checkpoint && position !== checkpoint.facelets) return fail('position_mismatch');
  }
  clearRecovery(r);
  return timeTurns(r);
}
