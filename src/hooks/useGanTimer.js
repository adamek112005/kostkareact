import { useCallback, useEffect, useRef, useState } from 'react';
import { connectGan } from '../services/ganCube.js';
import { applyFaceletMove, computeMoveCount, extractSolveCases, SOLVED_FACELETS } from '../domain/cubeEngine.js';
import { shortcutBlocker } from '../domain/cubeShortcuts.js';
import { checkCustomStart, parseCustomScramble, MAX_SCRAMBLE_MOVES } from '../domain/customScramble.js';
import { advanceScrambleTracker, createScrambleTracker, describeScramble, generateScramble, scrambleState } from '../domain/scramble.js';
import { observeCubeMove } from '../domain/observeCubeMove.js';
import { cubeSerial, compareCubeSerial, shouldRebaseInitialSerial } from '../domain/cubeSerial.js';
import { distance, isPreMoveSnapshot, resetMoveStream, updateRecovery } from '../domain/cubeRecovery.js';
import { startRecovery, collectRecovery, stopRecovery } from '../domain/solveRecovery.js';
import { queuedMoveTime, restoreRecoveredClock, usableLocalTimestamp } from '../domain/cubeMoveTime.js';
import { calibrateSolveMoves } from '../domain/calibrateSolveMoves.js';
import { createCubeDiagnostics } from '../domain/cubeDiagnostics.js';
import { normalizeCubeEventMove } from '../domain/cubeEventMove.js';
import { scheduleFaceletsRefresh } from '../domain/faceletsRefresh.js';
import { isValidCubeSnapshot } from '../domain/cubeSnapshot.js';
import { SCRAMBLE_WAIT_MS, POST_SOLVE_PENALTY_MS, POST_SOLVE_PACKET_GRACE_MS, cubeScrambleProgress } from '../domain/cubeTiming.js';
import { NEW_SOLVE_MOVE_FORMAT, prepareNewSolveMoves } from '../domain/newSolveMoves.js';

const RECONNECT_DELAYS_MS = [1000, 3000, 6000];
const STABLE_LINK_MS = 30000;

const busy = s => ['running', 'settling', 'saving', 'interrupted'].includes(s.phase);

function measureSolve(s, hostMs, dnf) {
  // Use one monotonic phone clock across links. A new Bluetooth connection
  // can restart the hardware clock, making a single linear fit unsafe.
  const resumed = !s.manual && s.resumed;
  const calibrated = !s.manual && !dnf && !resumed ? calibrateSolveMoves(s.moves, hostMs)
    : { moves: s.moves, duration: null, method: resumed ? 'host-continuous' : 'host' };
  const uncertain = calibrated.uncertain || (resumed &&
    (s.clockUncertain || s.moves[0]?.approximate || s.moves.at(-1)?.approximate));
  const ms = calibrated.duration ?? hostMs;
  const moves = prepareNewSolveMoves(calibrated.moves);
  const count = computeMoveCount(moves);
  const estimated = moves.filter(move => move.approximate).length;
  return {
    fields: { time: Number((ms / 1000).toFixed(2)), ms, count, tps: ms ? Number((count / (ms / 1000)).toFixed(2)) : 0, moves, ...(estimated || calibrated.uncertain ? { timingApproximate: true } : {}), ...(!dnf && (!ms || uncertain) ? { unverifiedTime: true } : {}), ...(resumed ? { reconnected: true } : {}), ...(dnf && s.incomplete ? { incompleteMoves: true } : {}) },
    diagnostics: { method: calibrated.method, hostMs, calibratedMs: calibrated.duration, estimated },
  };
}

export function useGanTimer(onSolve, connectCube = connectGan, generateScrambleFn = generateScramble) {
  const [view, setView] = useState({ status: 'disconnected', battery: null, facelets: SOLVED_FACELETS, phase: 'idle', elapsed: 0, scramble: '', message: '' });
  const current = useRef(null);
  if (!current.current) current.current = { connection: null, facelets: SOLVED_FACELETS, phase: 'idle', moves: [], scramble: '', target: null, start: 0, serials: [], pendingMoves: new Map(), positions: [], lastSerial: null, lastMoveAt: 0, history: [], index: -1 };
  const connectAttempt = useRef(0);
  const reconnectTimer = useRef(null);
  const statusRef = useRef(view.status);
  statusRef.current = view.status;
  const onSolveRef = useRef(onSolve);
  const moveListeners = useRef(new Set());
  const diagnostics = useRef(null);
  if (!diagnostics.current) diagnostics.current = createCubeDiagnostics();
  const record = useCallback((type, details = {}) => {
    try { diagnostics.current.record(type, { phase: current.current.phase, ...details }); } catch { /* Diagnostics cannot interrupt solve processing. */ }
  }, []);
  const getDiagnostics = useCallback(() => ({
    ...diagnostics.current.snapshot(),
    transport: current.current.connection?.transportStats?.() ?? null,
  }), []);
  const clearDiagnostics = useCallback(() => diagnostics.current.clear(), []);
  const waitForSave = useCallback(id => {
    const pending = current.current.saveWait;
    return pending && pending.id === id ? pending.promise : Promise.resolve();
  }, []);
  onSolveRef.current = onSolve;
  const failRecovery = useCallback((r, reason) => {
    const s = current.current;
    if (!r || r !== s.rejoin) return;
    record('rejoin_failed', { reason, turns: r.turns.size, elapsedMs: Math.round(performance.now()-r.started) });
    stopRecovery(s);
    s.syncing = false;
    s.needsReset = true;
    const checkpoint = r.checkpoints.get(Math.max(...r.checkpoints.keys()));
    if (checkpoint) {
      s.facelets = checkpoint.facelets;
      s.lastSerial = checkpoint.serial;
    }
    setView(v => ({ ...v, facelets: s.facelets,
      interrupted: 'Could not verify the full move sequence. You can keep the recorded part as a DNF.',
      message: 'Solve the cube and press Reset before continuing.' }));
  }, [record]);
  const shortcutListener = useRef(null);
  const subscribeShortcuts = useCallback(listener => {
    const notify = event => {
      try { listener(event); }
      catch (error) { record('shortcut_listener_error', { error:error?.name || 'Error' }); }
    };
    shortcutListener.current = notify;
    return () => { if (shortcutListener.current === notify) shortcutListener.current = null; };
  }, [record]);
  const subscribeMoves = useCallback(listener => { moveListeners.current.add(listener); return () => moveListeners.current.delete(listener); }, []);
  const armScramble = useCallback(now => {
    const s = current.current;
    s.phase = 'armed'; s.armedAt = now; s.correctionMoves = [];
    clearTimeout(s.armTimer);
    setView(v => ({ ...v, readyToSolve: false }));
    s.armTimer = setTimeout(() => {
      s.armTimer = null;
      if (s.phase === 'armed' && s.armedAt === now) setView(v => ({ ...v, readyToSolve: true }));
    }, Math.max(0, now + SCRAMBLE_WAIT_MS - performance.now()));
  }, []);

  const chooseScramble = useCallback((scramble, followed = false) => {
    shortcutListener.current?.(null);
    const s = current.current;
    if (s.gap) { resetMoveStream(s); s.needsReset = true; }
    s.scrambleRequest = (s.scrambleRequest || 0) + 1;
    clearTimeout(s.armTimer); s.armTimer = null;
    const correctionMoves = s.pendingResult?.extraMoves || s.postSolveMoves || [];
    s.postSolveMoves = null; s.pendingResult = null;
    s.followMoves = null;
    if (!followed && s.connection && s.facelets !== SOLVED_FACELETS && !correctionMoves.length) s.needsReset = true;
    s.scramble = scramble; s.target = scrambleState(scramble); s.tracker = createScrambleTracker(scramble); s.phase = 'scrambling'; s.moves = []; s.generating = false; s.timingApproximate = false;
    if (correctionMoves.length && s.facelets !== SOLVED_FACELETS && !s.needsReset) { s.phase = 'postsolve-correcting'; s.correctionMoves = correctionMoves; }
    if (followed) {
      s.tracker.performed = s.tracker.groups.slice();
      armScramble(s.lastMoveAt);
    }
    setView(v => ({ ...v, scramble, scrambleProgress: cubeScrambleProgress(s), phase: s.phase, readyToSolve: false, generating: false, message: s.needsReset ? 'Solve the cube and press Reset after reconnecting before using it again.' : '' }));
    if (s.needsReset && s.connection) void s.connection.send('REQUEST_FACELETS', { reason: 'scramble_sync' }).catch(() => {});
  }, [armScramble]);
  const beginFollow = useCallback(() => {
    const s = current.current;
    if (statusRef.current !== 'connected') return 'Connect your smart cube first.';
    const error = checkCustomStart(s,true);
    if (error) return error;
    if (!s.followMoves) {
      shortcutListener.current?.(null);
      s.followMoves = [];
      setView(v => ({...v}));
    }
    return null;
  }, []);
  const cancelFollow = useCallback(() => {
    const s = current.current;
    if (!s.followMoves) return;
    s.followMoves = null;
    if (s.phase === 'scrambling' && s.connection && !s.needsReset && s.facelets === s.target) armScramble(performance.now());
    setView(v => ({...v, phase:s.phase, scrambleProgress:cubeScrambleProgress(s)}));
  }, [armScramble]);
  const confirmCustom = useCallback((text, following) => {
    const s = current.current;
    const connected = statusRef.current === 'connected';
    if (following && (!connected || !s.followMoves)) return 'Recording stopped. Connect your cube and try again.';
    if (statusRef.current === 'connecting') return 'Wait for the connection to finish.';
    const error = checkCustomStart(s,connected);
    if (error) return error;
    const result = parseCustomScramble(following ? s.followMoves.join(' ') : text);
    if (result.error) return result.error;
    if (following && result.target !== s.facelets) return 'Cube position differs from the recording. Solve the cube and try again.';
    s.history.push(result.scramble);
    s.index = s.history.length - 1;
    (s.customScrambles ??= new Set()).add(result.scramble);
    chooseScramble(result.scramble,following);
    return null;
  }, [chooseScramble]);
  const nextScramble = useCallback(async (shortcut = false) => {
    const s = current.current;
    if (busy(s)) return;
    if (s.index + 1 < s.history.length) { s.index++; chooseScramble(s.history[s.index]); return; }
    const request = s.scrambleRequest = (s.scrambleRequest || 0) + 1;
    s.generating = true; setView(v => ({ ...v, generating: true }));
    const requestedPhase = s.phase;
    const lastPosition = s.positions.at(-1);
    const connection = s.connection;
    const generation = s.resetGeneration;
    const scramble = await generateScrambleFn();
    if (request !== s.scrambleRequest) return;
    if (busy(s) || (s.scramble && requestedPhase !== 'idle' && (s.phase !== requestedPhase || s.positions.at(-1) !== lastPosition ||
        s.connection !== connection || s.resetGeneration !== generation || s.followMoves)) ||
        (shortcut === true && (s.phase !== 'scrambling' || s.gap || s.needsReset || s.deferredSnapshot))) {
      s.generating = false;
      setView(v => ({ ...v, generating: false }));
      return;
    }
    s.history.push(scramble); s.index = s.history.length - 1; chooseScramble(scramble);
  }, [chooseScramble, generateScrambleFn]);
  const previousScramble = useCallback(() => {
    const s = current.current;
    if (busy(s)) return;
    if (s.index > 0) { s.index--; chooseScramble(s.history[s.index]); }
  }, [chooseScramble]);
  const reuseScramble = useCallback((scramble, custom = false) => {
    if (!scramble?.trim()) return;
    const s = current.current;
    if (busy(s)) return;
    if (custom || scramble.trim().split(/\s+/).length < 3) (s.customScrambles ??= new Set()).add(scramble.trim());
    s.history.push(scramble.trim());
    s.index = s.history.length - 1;
    chooseScramble(s.history[s.index]);
  }, [chooseScramble]);
  const persist = useCallback(async (s, solve, now, pendingResult, resolveSave, rejectSave) => {
    const { ms, moves, dnf } = solve;
    try {
      await onSolveRef.current(solve);
    } catch (error) {
      rejectSave(error);
      s.failed = { solve, now, pendingResult };
      s.phase = 'interrupted'; s.interruptedAt = now;
      setView(v => ({ ...v, phase: 'interrupted', elapsed: ms, pendingSolve: null, failedSolve: solve,
        interrupted: 'Could not save this result. Retry or export it before discarding.' }));
      return;
    }
    s.failed = null;
    resolveSave();
    record('solve_finished', { dnf, plus2: Boolean(solve.plus2), manual: Boolean(s.manual), moveCount: moves.length, durationMs: ms });
    s.postSolveMoves = pendingResult?.extraMoves || null;
    s.phase = 'idle'; s.manual = false; s.dataUncertain = false; setView(v => ({ ...v, phase: 'idle', elapsed: ms, manual: false, pendingSolve: null, failedSolve: null, lastSolve: solve, interrupted: null }));
    nextScramble();
  }, [nextScramble, record]);
  const retrySave = useCallback(() => {
    const s = current.current;
    if (s.phase !== 'interrupted' || !s.failed) return;
    const { solve, now, pendingResult } = s.failed;
    s.phase = 'saving';
    setView(v => ({ ...v, phase: 'saving', pendingSolve: solve, interrupted: null }));
    let rejectSave;
    const promise = new Promise((resolve, reject) => {
      rejectSave = reject;
      void persist(s, solve, now, pendingResult, resolve, reject);
    });
    void promise.catch(() => {});
    s.saveWait = { id: solve.id, promise, reject: rejectSave };
    return promise;
  }, [persist]);
  const finish = useCallback(async (now, dnf = false) => {
    const s = current.current;
    if (s.phase !== 'running') return;
    if (!dnf && s.dataUncertain) {
      record('solve_interrupted', { reason: 'uncertain_moves', moveCount: s.moves.length });
      s.phase = 'interrupted'; s.interruptedAt = now; s.needsReset = true;
      setView(v => ({ ...v, phase: 'interrupted', elapsed: Math.max(0, now - s.start), interrupted: 'Some cube moves may be missing. The solve cannot be verified.' }));
      return;
    }
    const hostMs = Math.max(0, Math.round(now - s.start));
    let timing = measureSolve(s, hostMs, dnf);
    // Independent devices can finish in the same millisecond; unique IDs
    // prevent one result overwriting another during synchronization.
    const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const solvedAt = new Date(Date.now() - Math.max(0, performance.now() - now)).toISOString();
    const base = { id, ...(s.customScrambles?.has(s.scramble) ? { customScramble: true } : {}), puzzle:'3x3', scramble: s.scramble, dnf, moveFormat: NEW_SOLVE_MOVE_FORMAT, solvedAt };
    let solve = { ...base, ...timing.fields };
    let resolveSave, rejectSave;
    const savePromise = new Promise((resolve, reject) => { resolveSave = resolve; rejectSave = reject; });
    // A caller may never open the temporary result; avoid an unhandled rejection.
    void savePromise.catch(() => {});
    s.saveWait = { id, promise: savePromise, reject: rejectSave };
    if (s.manual) solve.manual = true;
    const pendingResult = !s.manual && !dnf ? { endedAt: now, extraMoves: [], plus2: false } : null;
    s.pendingResult = pendingResult;
    s.phase = pendingResult ? 'settling' : 'saving';
    setView(v => ({ ...v, phase: s.phase, elapsed: solve.ms, pendingSolve: solve }));
    if (pendingResult) {
      await new Promise(resolve => setTimeout(resolve, Math.max(0, now + POST_SOLVE_PENALTY_MS + POST_SOLVE_PACKET_GRACE_MS - performance.now())));
      if (s.gap) await s.gap.settled;
      if (s.pendingResult !== pendingResult) return;
      if (pendingResult.invalid) {
        s.pendingResult = null; s.phase = 'interrupted'; s.interruptedAt = now; s.needsReset = true;
        rejectSave(new Error('The solve could not be verified.'));
        setView(v => ({ ...v, phase: 'interrupted', pendingSolve: null, interrupted: 'The cube position differs from the recorded moves. The solve cannot be verified.' }));
        return;
      }
      if (pendingResult.clockRestored) timing = measureSolve(s, hostMs, false);
      solve = { ...base, ...timing.fields, ...(pendingResult.plus2 ? { plus2: true } : {}),
        ...(pendingResult.uncertainPenalty && !pendingResult.plus2 ? { unverifiedTime: true, uncertainPenalty: true } : {}) };
      s.phase = 'saving'; setView(v => ({ ...v, phase: 'saving', elapsed: solve.ms, pendingSolve: solve }));
    }
    if (!s.manual) record('solve_timing', timing.diagnostics);
    if (!s.manual) {
      try { solve.cases = extractSolveCases(solve); }
      catch { record('case_analysis_unavailable', { id }); }
    }
    await persist(s, solve, now, pendingResult, resolveSave, rejectSave);
  }, [persist, record]);
  const resolveInterrupted = useCallback(saveDnf => {
    const s = current.current;
    if (s.phase !== 'interrupted') return;
    if (s.rejoin) {
      record('rejoin_failed', { reason: 'cancelled' });
      stopRecovery(s);
    }
    s.saveWait?.reject(new Error('The previous solve was not saved.'));
    s.failed = null;
    s.saveWait = null;
    if (saveDnf) { s.phase = 'running'; finish(s.interruptedAt, true); }
    else {
      s.phase = 'idle'; s.moves = []; s.manual = false; s.dataUncertain = false; s.pendingResult = null;
      s.saveWait = null;
      setView(v => ({ ...v, phase: 'idle', elapsed: 0, failedSolve: null, pendingSolve: null, interrupted: null, manual: false }));
      nextScramble();
    }
  }, [finish, nextScramble, record]);
  const startManual = useCallback(() => {
    const s = current.current;
    if (statusRef.current !== 'disconnected' || s.connection || ['running', 'settling', 'saving', 'interrupted'].includes(s.phase) || s.generating || !s.scramble) return;
    clearTimeout(reconnectTimer.current);
    s.resumed = s.incomplete = s.clockUncertain = false;
    s.manual = true; s.dataUncertain = false; s.start = performance.now(); s.moves = []; s.phase = 'running';
    setView(v => ({ ...v, phase: 'running', elapsed: 0, manual: true, message: '' }));
  }, []);
  const stopManual = useCallback(() => { if (current.current.manual) finish(performance.now()); }, [finish]);
  const applyMove = useCallback((move, now, approximate = false, clocks = {}) => {
    const s = current.current;
    if (!observeCubeMove(s, move, now, moveListeners.current, error => record('visual_listener_error', { error: error?.name || 'Error' }), { ...clocks, approximate })) return;
    if (s.phase === 'scrambling') {
      s.tracker = advanceScrambleTracker(s.tracker, move, s.facelets);
      if (s.followMoves) {
        if (s.followMoves.length <= MAX_SCRAMBLE_MOVES) s.followMoves = [...s.followMoves,move];
      } else if (s.facelets === s.target || describeScramble(s.tracker).complete) armScramble(now);
    } else if (s.phase === 'armed') {
      if (now - s.armedAt < SCRAMBLE_WAIT_MS) {
        clearTimeout(s.armTimer); s.armTimer = null; s.phase = 'correcting'; s.correctionMoves = [move];
        setView(v => ({ ...v, readyToSolve: false }));
        record('early_scramble_move', { move });
        return;
      }
      if (s.generating) {
        s.scrambleRequest++; s.generating = false;
        setView(v => ({ ...v, generating: false }));
      }
      s.resumed = s.incomplete = s.clockUncertain = false;
      s.phase = 'running'; s.start = now; s.moves = [{ m: move, t: 0, ...clocks, ...(approximate ? { approximate: true } : {}) }];
      record('solve_started', { move });
    } else if (s.phase === 'correcting' || s.phase === 'postsolve-correcting') {
      s.correctionMoves.push(move);
      const target = s.phase === 'correcting' ? s.target : SOLVED_FACELETS;
      if (s.facelets === target) {
        s.correctionMoves = [];
        if (s.phase === 'correcting') armScramble(now);
        else s.phase = 'scrambling';
      }
    } else if ((s.phase === 'settling' || s.phase === 'saving' || s.phase === 'idle') && s.pendingResult) {
      s.pendingResult.extraMoves.push(move);
      if (s.resumed && (approximate || s.moves.at(-1)?.approximate)) {
        s.pendingResult.uncertainPenalty = true;
        return;
      }
      if (now >= s.pendingResult.endedAt && now - s.pendingResult.endedAt <= POST_SOLVE_PENALTY_MS && !s.pendingResult.plus2) {
        s.pendingResult.plus2 = true;
        setView(v => ({ ...v, pendingSolve: v.pendingSolve ? { ...v.pendingSolve, plus2: true } : null }));
      }
    } else if (s.phase === 'running') {
      s.moves.push({ m: move, t: Math.max(0, Math.round(now - s.start)), ...clocks, ...(approximate ? { approximate: true } : {}) });
    }
  }, [armScramble, record]);
  const handleEvent = useCallback((event, replayItem) => {
    const s = current.current;
    if (!event || typeof event !== 'object') { record('invalid_event'); return; }
    if (event.type === 'MOVE') record('move_received', { move: typeof event.move === 'string' ? event.move : typeof event.latestAlgLeaf?.toString === 'function' ? event.latestAlgLeaf.toString() : '', serial: Number.isFinite(event.serial) ? event.serial : null, localTimestamp: Number.isFinite(event.localTimestamp) ? event.localTimestamp : null, cubeTimestamp: Number.isFinite(event.cubeTimestamp) ? event.cubeTimestamp : null });
    else if (event.type === 'FACELETS') record('facelets_received', { serial: Number.isFinite(event.serial) ? event.serial : null, facelets: typeof event.facelets === 'string' && /^[URFDLB]{54}$/.test(event.facelets) ? event.facelets : null, pending: s.pendingMoves.size, lastSerial: s.lastSerial });
    else if (event.type === 'DISCONNECT' || event.type === 'BATTERY') record(event.type.toLowerCase(), event.type === 'BATTERY' ? { level: Number.isFinite(event.batteryLevel) ? event.batteryLevel : null } : { reason: event.reason || 'bluetooth' });
    if (event.type === 'BATTERY') { setView(v => ({ ...v, battery: event.batteryLevel })); return; }
    if (event.type === 'POSITION_MISSING' || event.type === 'DISCONNECT') shortcutListener.current?.(null);
    if (event.type === 'POSITION_MISSING') {
      if (!s.syncing) return;
      s.syncing = false;
      if (['correcting','postsolve-correcting','armed'].includes(s.phase)) s.phase = 'scrambling';
      s.needsReset = true;
      setView(v => ({ ...v, phase:s.phase, readyToSolve:false, message: 'No position received from the cube. Solve it and press Reset to try again.' }));
      return;
    }
    if (event.type === 'DISCONNECT') {
      s.followMoves = null;
      s.syncing = false;
      s.earlyShortcuts = null;
      if (s.gap && s.pendingResult) s.pendingResult.invalid = true;
      const interrupted = s.phase === 'running' && !s.manual;
      if (s.rejoin) failRecovery(s.rejoin, 'link_lost_again');
      if (interrupted) {
        s.incomplete = true;
        if (event.reason === 'bluetooth') {
          const r = startRecovery(s, failRecovery);
          if (r) record('rejoin_started', { serial: r.base, turns: s.moves.length, pending: r.pendingMoves.size });
        }
      }
      resetMoveStream(s);
      clearTimeout(s.armTimer);
      s.resetGeneration = (s.resetGeneration || 0) + 1; s.resetting = false;
      s.connection?.close(event.reason === 'pagehide' ? 'pagehide' : 'disconnect_event'); s.connection = null;
      if (interrupted) { s.interruptedAt = performance.now(); s.phase = 'interrupted'; }
      s.needsReset = true;
      setView(v => ({ ...v, status: 'disconnected', battery: null, ...(interrupted ? { phase: 'interrupted', elapsed: Math.max(0, s.interruptedAt - s.start), interrupted: 'The cube disconnected during your solve. Its final state is unknown.' } : {}), message: 'Cube disconnected. Solve the cube and press Reset after reconnecting.' })); return;
    }
    const maybeFinish = now => {
      // We consume a contiguous prefix. A queued *later* turn can be a
      // post-solve penalty and must not hide this solved position.
      if (s.phase !== 'running' || s.manual || s.needsReset) return;
      const solved = Array.from({ length: 6 }, (_, index) => s.facelets.slice(index * 9, index * 9 + 9)).every(face => [...face].every(sticker => sticker === face[4]));
      if (!solved) return;
      if (!s.customScrambles?.has(s.scramble) && computeMoveCount(s.moves) < 3) {
        // Old drills can have long notation but a one- or two-turn solution.
        // Never allow a solved snapshot alone to bypass the minimum-turn guard.
        if (!s.moves.length || s.moves.reduce((state, move) => applyFaceletMove(state, move.m), s.target) !== s.facelets) return;
        (s.customScrambles ??= new Set()).add(s.scramble);
      }
      void finish(now);
    };
    const applySnapshot = (snapshot, serial) => {
      const previous = s.facelets;
      const startup = s.syncing;
      s.syncing = false;
      const changed = previous !== snapshot;
      if (!startup && !s.needsReset && isPreMoveSnapshot(s, serial, snapshot, performance.now())) {
        record('facelets_ignored', { reason: 'known_previous_position', serial });
        return;
      }
      s.facelets = snapshot;
      if (changed) { s.positions = []; shortcutListener.current?.(null); }
      if (serial !== null && s.lastSerial === null) s.lastSerial = serial;
      record('facelets_applied', { serial, changed });
      if (changed && (s.phase === 'running' || s.phase === 'settling') && !s.manual) {
        // A position does not contain the lost moves or their timestamps.
        // Keep the correct picture, but never invent a verified solve.
        s.dataUncertain = true; s.needsReset = true; s.interruptedAt = performance.now();
        if (s.pendingResult) s.pendingResult.invalid = true;
        s.phase = 'interrupted';
        record('solve_interrupted', { reason: 'position_mismatch', moveCount: s.moves.length });
        setView(v => ({ ...v, facelets: snapshot, phase: 'interrupted', elapsed: Math.max(0, s.interruptedAt - s.start), pendingSolve: null, interrupted: 'The cube position differs from the recorded moves. The solve cannot be verified.', message: 'Cube position recovered. Solve the cube and press Reset before the next solve.' }));
        return;
      }
      // Only a device-confirmed scramble prefix can restore a clean baseline.
      // Never restore a running or interrupted attempt from a snapshot.
      const beforeSolve = ['scrambling','armed','correcting','postsolve-correcting'].includes(s.phase);
      if (beforeSolve && s.needsReset && !s.pendingResult && !s.resetting && !s.gap &&
          !s.pendingMoves.size && !s.deferredSnapshot && s.tracker &&
          (snapshot === SOLVED_FACELETS || (s.restorePrefix && s.tracker.prefixes.includes(snapshot)))) {
        clearTimeout(s.armTimer);
        s.phase = 'scrambling';
        s.correctionMoves = [];
        s.needsReset = s.dataUncertain = false;
        s.tracker = createScrambleTracker(s.scramble);
        s.serials = []; s.positions = []; s.lastMoveAt = 0; s.lastCubeTimestamp = null;
        shortcutListener.current?.(null);
        record('position_restored', {serial,solved:snapshot === SOLVED_FACELETS});
      }
      if (beforeSolve && s.needsReset && s.restorePrefix) {
        clearTimeout(s.armTimer);
        s.phase = 'scrambling';
        s.correctionMoves = [];
      }
      if (startup && s.needsReset && !beforeSolve && s.phase === 'idle' && snapshot===SOLVED_FACELETS && !s.pendingResult) {
        s.needsReset = s.dataUncertain = false;
      }
      s.restorePrefix = false;
      if (s.phase === 'scrambling' || s.phase === 'armed') {
        const prefix = s.tracker?.prefixes.lastIndexOf(snapshot) ?? -1;
        if (prefix >= 0 && !s.needsReset) {
          s.tracker = { ...s.tracker, performed: s.tracker.groups.slice(0, prefix).map(group => ({ ...group, turns: { ...group.turns } })) };
          if (snapshot === s.target || describeScramble(s.tracker).complete) { if (!s.followMoves && s.phase !== 'armed') armScramble(performance.now()); }
          else s.phase = 'scrambling';
        } else if (changed && prefix < 0) {
          s.needsReset = true; s.phase = 'scrambling';
        }
      } else if (changed && (s.phase === 'correcting' || s.phase === 'postsolve-correcting')) {
        s.needsReset = true;
      } else if (changed && s.phase === 'idle' && snapshot !== SOLVED_FACELETS && !s.lastMoveAt) {
        // A newly connected cube may already be scrambled; its current state
        // cannot be treated as the beginning of a scramble generated for solved.
        s.needsReset = true;
      }
      if (startup) record('position_sync_complete',{serial,needsReset:!!s.needsReset});
      setView(v => ({ ...v, facelets: snapshot, phase: s.phase, scrambleProgress: cubeScrambleProgress(s),
        ...(s.needsReset ? {message:'Cube position recovered. Solve the cube and press Reset before continuing.'}
          : startup || v.message?.includes('press Reset') ? {message:''} : changed ? {message:'Cube position synchronized.'} : {}) }));
    };
    const reconcileDeferred = () => {
      const snapshot = s.deferredSnapshot;
      if (!snapshot) return;
      const order = compareCubeSerial(snapshot.serial, s.lastSerial);
      if (order === 'ahead') return;
      s.deferredSnapshot = null;
      if (order === 'same') applySnapshot(snapshot.facelets, snapshot.serial);
      else record('facelets_ignored', { reason: 'stale_deferred', serial: snapshot.serial });
    };
    const recover = () => updateRecovery(s, record, () => {
      const snapshot = s.deferredSnapshot;
      record(snapshot ? 'facelets_gap_timeout' : 'move_gap_timeout', { lastSerial: s.lastSerial, serial: snapshot?.serial, pending: s.pendingMoves.size });
      s.dataUncertain = true; s.needsReset = true;
      s.deferredSnapshot = null;
      s.pendingMoves.clear(); s.serials = []; s.positions = [];
      clearTimeout(s.armTimer);
      if (snapshot) { s.lastSerial = snapshot.serial; s.facelets = snapshot.facelets; }
      if (s.pendingResult) s.pendingResult.invalid = true;
      const message = 'Some moves could not be recovered. Solve the cube and press Reset.';
      if (s.phase === 'running' && !s.manual) {
        s.interruptedAt = performance.now(); s.phase = 'interrupted';
        record('solve_interrupted', { reason: 'unrecovered_gap', moveCount: s.moves.length });
        setView(v => ({ ...v, facelets: s.facelets, phase: s.phase, elapsed: Math.max(0, s.interruptedAt - s.start), interrupted: 'Some cube moves may be missing. The solve cannot be verified.', message }));
      } else setView(v => ({ ...v, facelets: s.facelets, readyToSolve: false, message }));
      if (!snapshot) scheduleFaceletsRefresh(s, 'mismatch');
    });
    if (event.type === 'FACELETS') {
      if (s.resetting || event.source === 'moves' || !isValidCubeSnapshot(event.facelets)) {
        record('facelets_ignored', { reason: s.resetting ? 'reset_in_progress' : event.source === 'moves' ? 'derived_from_moves' : 'invalid_position' });
        return;
      }
      const snapshotSerial = cubeSerial(event.serial);
      if (shouldRebaseInitialSerial(s, event.facelets, snapshotSerial, SOLVED_FACELETS)) {
        record('initial_serial_rebased', { previousSerial: s.lastSerial, serial: snapshotSerial });
        s.lastSerial = snapshotSerial;
      }
      const order = compareCubeSerial(snapshotSerial, s.lastSerial);
      if (order === 'older') { record('facelets_ignored', { reason: 'stale', serial: snapshotSerial, lastSerial: s.lastSerial }); return; }
      if (order === 'ahead') {
        if (s.needsReset || s.phase === 'interrupted') {
          s.lastSerial = snapshotSerial;
          applySnapshot(event.facelets, snapshotSerial);
          return;
        }
        // A counter can precede its position, particularly at 255 -> 0.
        // One real turn cannot leave a valid position unchanged.
        if (distance(snapshotSerial, s.lastSerial) === 1 && event.facelets === s.facelets) {
          record('facelets_ignored', { reason: 'position_preceded_move', serial: snapshotSerial });
          return;
        }
        // A position never substitutes for the moves or their timestamps.
        if (!s.deferredSnapshot || compareCubeSerial(snapshotSerial, s.deferredSnapshot.serial) !== 'older') {
          s.deferredSnapshot = { facelets: event.facelets, serial: snapshotSerial, receivedAt: performance.now() };
        }
        record('facelets_deferred', { reason: 'awaiting_moves', serial: snapshotSerial });
        recover();
        return;
      }
      // Without a sequence number a changed snapshot cannot safely be ordered
      // against moves already received. A first position is still useful.
      if (order === 'unknown' && !s.syncing && s.lastMoveAt && event.facelets !== s.facelets) {
        record('facelets_ignored', { reason: 'unknown_order' }); return;
      }
      applySnapshot(event.facelets, snapshotSerial);
      maybeFinish(s.lastMoveAt || performance.now());
      return;
    }
    if (event.type !== 'MOVE') return;
    const rawMove = event.move || event.latestAlgLeaf?.toString();
    const move = normalizeCubeEventMove(rawMove);
    if (!move) { shortcutListener.current?.(null); record('move_rejected', { reason: 'unsupported_notation', move: typeof rawMove === 'string' ? rawMove : '' }); return; }
    const processMove = (item) => {
      const timing = item.timing ?? queuedMoveTime(item, s);
      if (Number.isFinite(timing.cubeTime)) {
        if (Number.isFinite(s.lastObservedClock) && timing.cubeTime < s.lastObservedClock) {
          record('cube_clock_regression', { previous: s.lastObservedClock, current: timing.cubeTime,
            serial: item.serial, afterReconnect: !!s.watchClock });
        }
        s.lastObservedClock = timing.cubeTime;
        s.watchClock = false;
      }
      const recoveredDuringSolve = timing.approximate && (s.phase === 'armed' || s.phase === 'running');
      if (recoveredDuringSolve) s.timingApproximate = true;
      s.lastCubeTimestamp = timing.cubeTime;
      if (item.serial !== null) {
        s.serials.push(item.serial); if (s.serials.length > 32) s.serials.shift();
        s.lastSerial = item.serial;
      }
      const lag = Math.max(0, Math.round(performance.now() - item.at));
      record('move_processed', { move: item.move, serial: item.serial, recovered: item.recovered, needsReset: Boolean(s.needsReset), lagMs: lag, approximate: timing.approximate, effectiveMs: Math.round(timing.at) });
      const before = s.facelets;
      // Check the synchronous timer state on both sides of this exact move.
      // React may not have rendered a newly armed or running timer yet.
      const blocked = shortcutBlocker(s);
      const resetOnly = blocked === 'reset_required';
      const rejected = event.fromHistory ? 'history' : item.recovered || timing.approximate ? 'approximate_time'
        : lag > 550 || item.at - timing.at > 550 ? 'delayed'
        : !shortcutListener.current ? 'ui_blocked' : resetOnly ? null : blocked;
      applyMove(item.move, timing.at, timing.approximate, { serial: item.serial, localTimestamp: item.localTimestamp, cubeTimestamp: timing.cubeTime });
      s.positions.push({ serial: item.serial, before, after: s.facelets, received: item.at });
      if (s.positions.length > 4) s.positions.shift();
      reconcileDeferred();
      maybeFinish(timing.at);
      const progress = s.phase === 'running' ? null : cubeScrambleProgress(s);
      setView(v => ({ ...v, facelets: s.facelets, phase: s.phase, lastMoveAt: s.lastMoveAt, ...(progress && { scrambleProgress: progress }), ...(recoveredDuringSolve ? { message: 'A move was recovered by the cube, but its timing may be inaccurate.' } : {}) }));
      scheduleFaceletsRefresh(s, 'after_move');
      const reason = rejected || (shortcutBlocker(s) !== blocked ? 'state_changed' : null);
      if (reason && s.phase === 'scrambling') record('shortcut_rejected',{reason,serial:item.serial});
      const report = reason ? null : { move:item.move, before, after:s.facelets, at:item.at, cubeTime:timing.cubeTime, resetOnly };
      if (s.earlyShortcuts) {
        if (!report) s.earlyShortcuts.length = 0;
        else if (s.earlyShortcuts.length < 4) s.earlyShortcuts.push(report);
        else s.earlyShortcuts.length = 0;
      } else shortcutListener.current?.(report);
    };
    if (replayItem) {
      processMove(replayItem);
      return;
    }
    const serial = cubeSerial(event.serial);
    const at = performance.now();
    const localTimestamp = usableLocalTimestamp(event.localTimestamp, at);
    const item = { move, serial, at, recovered: localTimestamp === null, localTimestamp, cubeTimestamp: event.cubeTimestamp };
    if (event.fromHistory && (!s.gap?.requested.has(serial) || s.needsReset || s.phase === 'interrupted')) {
      record('move_rejected', { reason: 'unrequested_history', serial });
      return;
    }
    if (serial === null) { processMove(item); return; }
    const ahead = s.lastSerial === null ? 1 : distance(serial, s.lastSerial);
    if (!ahead || ahead > 128 || s.serials.includes(serial)) {
      if (s.serials.includes(serial) && (s.phase === 'running' || s.phase === 'settling') && restoreRecoveredClock(s.moves, item)) {
        if (s.pendingResult) s.pendingResult.clockRestored = true;
        if (s.lastSerial === serial) s.lastCubeTimestamp = item.cubeTimestamp;
        record('move_clock_restored', { serial, move: item.move });
        return;
      }
      record('move_rejected', { reason: ahead && !s.serials.includes(serial) ? 'stale_serial' : 'duplicate_serial', serial, lastSerial: s.lastSerial });
      return;
    }
    if (s.needsReset || s.phase === 'interrupted') { processMove(item); return; }
    if (ahead > 1) {
      shortcutListener.current?.(null);
      const queued = s.pendingMoves.get(serial);
      if (queued && (!queued.recovered || item.recovered)) {
        record('move_rejected', { reason: 'duplicate_serial', serial, lastSerial: s.lastSerial });
        return;
      }
      s.pendingMoves.set(serial, item);
      record('move_queued', { move, serial, lastSerial: s.lastSerial, distance: ahead, pending: s.pendingMoves.size });
      recover();
      return;
    }
    processMove(item);
    while (s.pendingMoves.size) {
      const next = (s.lastSerial + 1) & 255;
      const queued = s.pendingMoves.get(next);
      if (!queued) break;
      s.pendingMoves.delete(next);
      processMove(queued);
    }
    recover();
  }, [applyMove, armScramble, finish, record, failRecovery]);
  useEffect(() => {
    // When the document is being left or placed in the back-forward cache,
    // timers may stop entirely. Release a live connection while still able to.
    const onPageHide = () => {
      failRecovery(current.current.rejoin, 'pagehide');
      clearTimeout(reconnectTimer.current);
      connectAttempt.current++;
      if (current.current.connection) handleEvent({ type: 'DISCONNECT', reason: 'pagehide' });
      else setView(v => v.status === 'connecting' ? { ...v, status: 'disconnected' } : v);
    };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, [handleEvent, failRecovery]);
  const connect = useCallback(async (options = {}, retry = 0) => {
    if (current.current.connection || current.current.manual) return;
    if (current.current.rejoin) options = { ...options, expectedDeviceId: current.current.rejoin.device };
    clearTimeout(reconnectTimer.current);
    const attempt = ++connectAttempt.current;
    let connectedAt = null, lostDuringSetup = false, deviceMismatch = false;
    const queueReconnect = (id, index) => {
      const token = connectAttempt.current;
      const canRetry = () => token === connectAttempt.current && !current.current.connection &&
        !current.current.manual && globalThis.document?.visibilityState === 'visible';
      if (!id || !canRetry()) return;
      const delayMs = RECONNECT_DELAYS_MS[index];
      if (delayMs == null) {
        failRecovery(current.current.rejoin, 'reconnect_exhausted');
        record('reconnect_exhausted', { attempts: index });
        setView(v => ({ ...v, message: 'Could not reconnect. Wake the cube and press Connect.' }));
        return;
      }
      record('reconnect_scheduled', { attempt: index + 1, delayMs });
      reconnectTimer.current = setTimeout(() => {
        if (canRetry()) void connect({ expectedDeviceId: id, reconnect: true }, index + 1);
      }, delayMs);
    };
    const state = current.current;
    // Capture only gesture reports during the write acknowledgement.
    // The timer already consumes the actual turns exactly once, in real time.
    state.earlyShortcuts = [];
    state.restorePrefix = true;
    state.syncing = false;
    shortcutListener.current?.(null);
    record(options.reconnect ? 'reconnect_requested' : 'connect_requested', { attempt: retry || undefined });
    setView(v => ({ ...v, status: 'connecting', message: '' }));
    const acceptRecoveryEvent = (r, event, now) => {
      if (state.rejoin !== r) return;
      if (!r.connection) {
        // Events can arrive before connectCube resolves. Check the identity
        // of the returned connection before touching the attempt.
        if (r.queued.length >= 128) return failRecovery(r, 'queue_full');
        r.queued.push({event, now});
        return;
      }
      const items = collectRecovery(r, event, now, record);
      if (!items) return;
      stopRecovery(state);
      state.lastSerial = r.base;
      state.lastMoveAt = r.lastAt;
      state.lastCubeTimestamp = r.clock;
      state.facelets = r.position;
      state.resumed = true;
      state.incomplete = state.syncing = state.restorePrefix = state.needsReset = false;
      state.clockUncertain ||= Math.abs((Date.now() - r.wall) - (performance.now() - r.started)) > 1000;
      state.phase = 'running';
      record('rejoin_verified', { serial: r.base, turns: items.length, history: items.filter(item => item.recovered).length,
        elapsedMs: Math.round(performance.now()-r.started), clockUncertain: state.clockUncertain });
      setView(v => ({ ...v, phase: 'running', interrupted: null, facelets: r.position,
        elapsed: performance.now() - state.start, message: 'Connection restored. Move sequence verified.' }));
      for (const item of items) {
        handleEvent({ type:'MOVE', ...item, fromHistory: item.recovered }, item);
      }
    };
    const safeHandleEvent = (event, receivedAt = performance.now()) => {
      if (attempt !== connectAttempt.current || lostDuringSetup) return;
      try {
        const s = current.current;
        const id = s.connection?.reconnectDeviceId;
        if (s.rejoin && event?.type === 'DISCONNECT' && connectedAt === null) {
          lostDuringSetup = true;
          record('rejoin_setup_lost');
          return;
        }
        if (s.rejoin && ['FACELETS','MOVE','POSITION_MISSING'].includes(event?.type)) {
          acceptRecoveryEvent(s.rejoin, event, receivedAt);
          return;
        }
        handleEvent(event);
        if (event?.type !== 'DISCONNECT') return;
        // A failed handshake is handled by the same catch as a failed connect.
        if (connectedAt === null) { lostDuringSetup = true; return; }
        ++connectAttempt.current;
        if (event.reason !== 'bluetooth') return;
        // A link which drops immediately after reconnect still spends a retry.
        // Only a validated recovery can resume a timed attempt.
        queueReconnect(id, performance.now() - connectedAt < STABLE_LINK_MS ? retry : 0);
      }
      catch (error) {
        const s = current.current;
        record('event_handler_error', { eventType: typeof event?.type === 'string' ? event.type : 'unknown', error: error?.name || 'Error' });
        if (event?.type !== 'MOVE' && event?.type !== 'FACELETS') return;
        failRecovery(s.rejoin, 'event_error');
        resetMoveStream(s);
        s.needsReset = s.dataUncertain = true;
        if (s.pendingResult) s.pendingResult.invalid = true;
        if (s.phase === 'running' && !s.manual) void finish(performance.now());
        setView(v => ({ ...v, message: 'A cube event could not be processed. Solve the cube and press Reset.' }));
      }
    };
    try {
      const connection = await connectCube(safeHandleEvent, { ...options, resumeSerial: state.rejoin?.base, onDiagnostic: record, onSynchronizing: () => {
        if (attempt !== connectAttempt.current || lostDuringSetup) return;
        state.syncing = true;
        state.needsReset = true;
        record('position_sync_started');
        setView(v=>({...v}));
      }, isSolving: () => !!current.current.rejoin || ['running', 'settling', 'saving'].includes(current.current.phase) });
      if (attempt !== connectAttempt.current) { connection.close('pagehide'); return; }
      if (lostDuringSetup) { connection.close('disconnect_event'); throw new Error('Cube disconnected during setup.'); }
      const r = state.rejoin;
      const identity = connection.deviceId || connection.reconnectDeviceId;
      if (r && (identity !== r.device || r.generation !== connection.generation)) {
        deviceMismatch = true;
        connection.close('unexpected_device');
        failRecovery(r, 'wrong_device');
        throw new Error('The reconnected cube does not match the previous one.');
      }
      connectedAt = performance.now();
      state.watchClock = !!options.reconnect || !!r;
      if (!state.watchClock) state.lastObservedClock = null;
      current.current.connection = connection; record('connect_success', { reconnect: !!options.reconnect, attempt: retry || undefined });
      const reports = state.earlyShortcuts;
      state.earlyShortcuts = null;
      setView(v => ({ ...v, status: 'connected', deviceName: connection?.deviceName || '', message: !state.syncing && state.needsReset ? 'Connected. Solve the cube and press Reset before continuing.' : v.message }));
      if (r) {
        r.connection = connection;
        for (const item of r.queued.splice(0)) safeHandleEvent(item.event, item.now);
      }
      if (reports?.length && !shortcutBlocker(state) && performance.now()-reports[0].at <= 550) {
        for (const report of reports) shortcutListener.current?.(report);
      }
    }
    catch (error) {
      if (attempt !== connectAttempt.current) return;
      state.syncing = false;
      state.earlyShortcuts = null;
      if (state.rejoin) state.rejoin.queued = [];
      ++connectAttempt.current;
      const status = /^GATT disconnected: (\d+)$/.exec(error?.message);
      record('connect_failed', { error: error?.name || 'Error', reconnect: !!options.reconnect,
        attempt: retry || undefined, gattStatus: status ? Number(status[1]) : undefined });
      setView(v => ({ ...v, status: 'disconnected', battery: null, message: error?.message || 'Connection failed.' }));
      if (options.reconnect && !deviceMismatch) queueReconnect(options.expectedDeviceId, retry);
    }
  }, [handleEvent, connectCube, record, finish, failRecovery]);
  const disconnect = useCallback((reason = 'user') => {
    const s = current.current;
    connectAttempt.current++;
    clearTimeout(reconnectTimer.current);
    failRecovery(s.rejoin, 'disconnect_requested');
    s.syncing = false; s.earlyShortcuts = null; s.followMoves = null;
    shortcutListener.current?.(null);
    record('disconnect_requested', { reason });
    clearTimeout(s.armTimer);
    if (s.gap && s.pendingResult) s.pendingResult.invalid = true;
    resetMoveStream(s);
    s.resetGeneration = (s.resetGeneration || 0) + 1; s.resetting = false;
    if (s.connection) s.needsReset = true;
    s.connection?.close(reason); s.connection = null;
    const interrupted = s.phase === 'running' && !s.manual;
    if (interrupted) { s.phase = 'interrupted'; s.interruptedAt = performance.now(); }
    setView(v => ({ ...v, status: 'disconnected', battery: null, ...(interrupted ? {
      phase: 'interrupted', elapsed: Math.max(0, s.interruptedAt - s.start), interrupted: 'The cube was disconnected during your solve.',
    } : {}) }));
  }, [record, failRecovery]);
  const reset = useCallback(async () => {
    const s = current.current;
    shortcutListener.current?.(null);
    record('reset_requested');
    if (s.resetting || s.phase === 'settling' || s.phase === 'saving' || s.phase === 'interrupted') return;
    s.followMoves = null;
    if (s.generating && s.scramble) {
      s.scrambleRequest++; s.generating = false;
      setView(v => ({ ...v, generating: false }));
    }
    if (s.phase === 'running') {
      resetMoveStream(s);
      s.interruptedAt = performance.now(); s.phase = 'interrupted'; s.needsReset = !s.manual;
      setView(v => ({ ...v, phase: 'interrupted', elapsed: Math.max(0, s.interruptedAt - s.start), interrupted: 'The solve was interrupted by a reset.' }));
      return;
    }
    s.syncing = false; s.restorePrefix = false;
    resetMoveStream(s);
    clearTimeout(s.armTimer); s.armTimer = null; s.correctionMoves = []; s.pendingResult = null; s.postSolveMoves = null;
    const connection = s.connection;
    const generation = s.resetGeneration = (s.resetGeneration || 0) + 1;
    s.resetting = Boolean(connection);
    s.facelets = SOLVED_FACELETS; s.phase = 'scrambling'; s.moves = []; if (connection) s.needsReset = true; s.dataUncertain = false; s.timingApproximate = false; s.tracker = createScrambleTracker(s.scramble);
    setView(v => ({ ...v, facelets: SOLVED_FACELETS, phase: 'scrambling', scrambleProgress: describeScramble(s.tracker), elapsed: 0, lastSolve: null, message: s.needsReset ? 'Solve the cube and press Reset after reconnecting before using it again.' : '' }));
    let timeout;
    try {
      if (connection) await Promise.race([connection.send('REQUEST_RESET', { reason: 'reset' }), new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('The cube did not respond')), 3000); })]);
      if (generation !== s.resetGeneration) return;
      s.resetting = false;
      if (connection && s.connection === connection) {
        if (s.lastMoveAt) setView(v => ({ ...v, message: 'Cube moved during reset. Solve it and press Reset again.' }));
        else {
          s.needsReset = false; setView(v => ({ ...v, message: '' }));
          void connection.send('REQUEST_FACELETS', { reason: 'reset' }).catch(() => setView(v => ({ ...v, message: 'Could not refresh the cube state. Try Reset again.' })));
        }
      }
    } catch (error) { if (generation === s.resetGeneration) setView(v => ({ ...v, message: `Reset failed: ${error.message}. Please try again.` })); }
    finally { clearTimeout(timeout); if (generation === s.resetGeneration) s.resetting = false; }
  }, [record]);
  useEffect(() => {
    if (!current.current.initialized) { current.current.initialized = true; nextScramble(); }
    return () => {
      connectAttempt.current++;
      clearTimeout(reconnectTimer.current);
      clearTimeout(current.current.armTimer);
      stopRecovery(current.current);
      resetMoveStream(current.current);
      current.current.resetGeneration = (current.current.resetGeneration || 0) + 1;
      current.current.connection?.close('app_unmount');
      current.current.connection = null;
    };
  }, [nextScramble]);
  return { ...view, recovering: !!current.current.rejoin,
    canRejoin: !!current.current.rejoin && !current.current.rejoin.auto && view.status === 'disconnected',
    beginFollow, cancelFollow, confirmCustom, followMoves:current.current.followMoves, recordShortcut:record, syncing:!!current.current.syncing, needsReset:!!current.current.needsReset, startedAt: current.current.start, connect, disconnect, reset, nextScramble, previousScramble, reuseScramble, subscribeMoves, subscribeShortcuts, getDiagnostics, clearDiagnostics, startManual, stopManual, resolveInterrupted, retrySave, waitForSave, markDnf: () => finish(performance.now(), true) };
}
