import { SOLVED_FACELETS } from './cubeEngine.js';

export const shortcutLabels = {
  reset: 'Reset cube', next: 'Next scramble', previous: 'Previous scramble',
  statistics: 'Open statistics', resetView: 'Reset 3D view', simulation: 'Switch simulation', solves: 'All solves',
  disconnect: 'Disconnect cube',
};
export const gestures = ['U4', 'D4', 'F4', 'B4', 'R4', 'L4'];
const defaults = { reset:'D4', next:'R4', previous:'L4', statistics:'U4', resetView:'F4', simulation:null, solves:null, disconnect:null };
export const confirmationMs = 5000;

export function assignShortcut(config, action, gesture) {
  const next = { ...config };
  if (gesture) {
    for (const [id, entry] of Object.entries(config)) {
      if (entry.gesture === gesture) next[id] = { gesture:null, enabled:false };
    }
  }
  next[action] = { gesture, enabled:!!gesture };
  return next;
}

export function normalizeShortcuts(input) {
  // Move only the old default binding. Preserve custom assignments and opt-outs.
  if (input && !input.resetView && input.simulation) {
    input = input.simulation.gesture === 'F4'
      ? { ...input, resetView:input.simulation, simulation:null }
      : { ...input, resetView:null };
  }
  const assigned = new Set();
  return Object.fromEntries(Object.entries(defaults).map(([action, fallback]) => {
    const entry = input?.[action];
    let gesture = entry === undefined ? fallback : gestures.includes(entry?.gesture) ? entry.gesture : null;
    if (assigned.has(gesture)) gesture = null;
    if (gesture) assigned.add(gesture);
    return [action, { gesture, enabled: Boolean(gesture && (entry === undefined || entry?.enabled === true)) }];
  }));
}

// Only observe accepted live reports. Never buffer or consume the timer's moves.
export function shortcutAllowed(s) {
  return s.phase === 'scrambling' && !!s.connection && !!s.scramble && !s.generating &&
    !s.resetting && !s.needsReset && !s.dataUncertain && !s.pendingResult && !s.gap &&
    !s.deferredSnapshot && !s.pendingMoves.size;
}

export function createShortcutReader(config, prompt, execute, dismissNotice) {
  const actions = new Map(Object.entries(normalizeShortcuts(config))
    .filter(([, entry]) => entry.enabled).map(([action, entry]) => [entry.gesture[0], action]));
  let run, pending;
  function clear() {
    run = null;
    if (pending) { pending = null; prompt(null); }
  }
  function push(event) {
    if (!event) return clear();
    const { move, before, after, at, cubeTime } = event;
    if (!/^[UDFBRL]'?$/.test(move)) return clear();
    // Bind by face, but keep the direction in run.move for all four turns.
    const face = move[0];
    if (pending && (at >= pending.expires || face !== 'U' || (!run && before !== pending.position))) return clear();
    // An uninterrupted spin of the U face must not confirm its own command.
    if (pending && !run && at < pending.acceptAfter) return clear();
    if (!pending && !actions.has(face) && !(face === 'U' && dismissNotice)) return clear();
    if (run && (run.move !== move || before !== run.after || at < run.last ||
        at - run.last > 550 || at - run.start > 1500 ||
        (Number.isFinite(cubeTime) && Number.isFinite(run.clock) && (cubeTime < run.clock || cubeTime - run.clock > 1500)))) {
      if (pending) return clear();
      run = null;
    }
    run ??= { move, count:0, start:at, clock:cubeTime, position:before };
    run.after = after;
    run.last = at;
    if (++run.count < 4) return;
    if (after !== run.position) return clear();
    run = null;
    if (pending) {
      const action = pending.action;
      clear();
      execute(action);
    } else if (face === 'U' && dismissNotice?.()) {
      // Dismissing a notice consumes the gesture, never the underlying moves.
      return;
    } else if (!actions.has(face)) {
      return;
    } else if (after === SOLVED_FACELETS) {
      execute(actions.get(face));
    } else {
      pending = { action:actions.get(face), position:after, acceptAfter:at + (face === 'U' ? 200 : 0), expires:at + confirmationMs };
      prompt(pending.action);
    }
  }
  return { push, clear };
}
