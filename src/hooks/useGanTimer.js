import { useCallback, useEffect, useRef, useState } from 'react';
import { connectGan } from '../services/ganCube.js';
import { computeMoveCount, extractSolveCases, SOLVED_FACELETS } from '../domain/cubeEngine.js';
import { advanceScrambleTracker, createScrambleTracker, describeScramble, generateScramble, scrambleState } from '../domain/scramble.js';
import { observeCubeMove } from '../domain/observeCubeMove.js';
import { cubeSerial, compareCubeSerial, shouldRebaseInitialSerial } from '../domain/cubeSerial.js';
import { moveEventTime } from '../domain/cubeMoveTime.js';
import { calibrateSolveMoves } from '../domain/calibrateSolveMoves.js';
import { createCubeDiagnostics } from '../domain/cubeDiagnostics.js';
import { normalizeCubeEventMove } from '../domain/cubeEventMove.js';
import { scheduleFaceletsRefresh } from '../domain/faceletsRefresh.js';
import { isValidCubeSnapshot } from '../domain/cubeSnapshot.js';
import { SCRAMBLE_WAIT_MS, POST_SOLVE_PENALTY_MS, POST_SOLVE_PACKET_GRACE_MS, cubeScrambleProgress } from '../domain/cubeTiming.js';
import { NEW_SOLVE_MOVE_FORMAT, prepareNewSolveMoves } from '../domain/newSolveMoves.js';

export function useGanTimer(onSolve, connectCube = connectGan, generateScrambleFn = generateScramble) {
  const [view, setView] = useState({ status: 'disconnected', battery: null, facelets: SOLVED_FACELETS, phase: 'idle', elapsed: 0, scramble: '', message: '' });
  const current = useRef({ connection: null, facelets: SOLVED_FACELETS, phase: 'idle', moves: [], scramble: '', target: null, start: 0, serials: [], lastSerial: null, lastMoveAt: 0, history: [], index: -1 });
  const connectAttempt = useRef(0);
  const statusRef = useRef(view.status);
  statusRef.current = view.status;
  const onSolveRef = useRef(onSolve);
  const moveListeners = useRef(new Set());
  const diagnostics = useRef(null);
  if (!diagnostics.current) diagnostics.current = createCubeDiagnostics();
  const record = useCallback((type, details = {}) => {
    try { diagnostics.current.record(type, { phase: current.current.phase, ...details }); } catch { /* Diagnostics cannot interrupt solve processing. */ }
  }, []);
  const getDiagnostics = useCallback(() => diagnostics.current.snapshot(), []);
  const clearDiagnostics = useCallback(() => diagnostics.current.clear(), []);
  const waitForSave = useCallback(id => {
    const pending = current.current.saveWait;
    return pending && pending.id === id ? pending.promise : Promise.resolve();
  }, []);
  onSolveRef.current = onSolve;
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

  const chooseScramble = useCallback(scramble => {
    const s = current.current;
    s.scrambleRequest = (s.scrambleRequest || 0) + 1;
    clearTimeout(s.armTimer); s.armTimer = null;
    const correctionMoves = s.pendingResult?.extraMoves || s.postSolveMoves || [];
    s.postSolveMoves = null; s.pendingResult = null;
    if (s.connection && s.facelets !== SOLVED_FACELETS && !correctionMoves.length) s.needsReset = true;
    s.scramble = scramble; s.target = scrambleState(scramble); s.tracker = createScrambleTracker(scramble); s.phase = 'scrambling'; s.moves = []; s.generating = false; s.timingApproximate = false;
    if (correctionMoves.length && s.facelets !== SOLVED_FACELETS && !s.needsReset) { s.phase = 'postsolve-correcting'; s.correctionMoves = correctionMoves; }
    setView(v => ({ ...v, scramble, scrambleProgress: cubeScrambleProgress(s), phase: s.phase, readyToSolve: false, generating: false, message: s.needsReset ? 'Solve the cube and press Reset after reconnecting before using it again.' : '' }));
    if (s.needsReset && s.connection) void s.connection.send('REQUEST_FACELETS', { reason: 'scramble_sync' }).catch(() => {});
  }, []);
  const nextScramble = useCallback(async () => {
    const s = current.current;
    if (s.phase === 'settling' || s.phase === 'saving') return;
    if (s.index + 1 < s.history.length) { s.index++; chooseScramble(s.history[s.index]); return; }
    const request = s.scrambleRequest = (s.scrambleRequest || 0) + 1;
    s.generating = true; setView(v => ({ ...v, generating: true }));
    const scramble = await generateScrambleFn();
    if (request !== s.scrambleRequest) return;
    s.history.push(scramble); s.index = s.history.length - 1; chooseScramble(scramble);
  }, [chooseScramble, generateScrambleFn]);
  const previousScramble = useCallback(() => {
    const s = current.current;
    if (s.phase === 'settling' || s.phase === 'saving') return;
    if (s.index > 0) { s.index--; chooseScramble(s.history[s.index]); }
  }, [chooseScramble]);
  const reuseScramble = useCallback(scramble => {
    if (!scramble?.trim()) return;
    const s = current.current;
    if (s.phase === 'settling' || s.phase === 'saving') return;
    s.history.push(scramble.trim());
    s.index = s.history.length - 1;
    chooseScramble(s.history[s.index]);
  }, [chooseScramble]);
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
    const calibrated = !s.manual && !dnf ? calibrateSolveMoves(s.moves, hostMs) : { moves: s.moves.map(move => ({ ...move })), duration: null, method: 'host' };
    const ms = calibrated.duration ?? hostMs;
    const moves = prepareNewSolveMoves(calibrated.moves);
    const count = computeMoveCount(moves);
    // Independent devices can finish in the same millisecond; unique IDs
    // prevent one result overwriting another during synchronization.
    const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const solvedAt = new Date(Date.now() - Math.max(0, performance.now() - now)).toISOString();
    const solve = { id, time: Number((ms / 1000).toFixed(2)), ms, count, tps: ms ? Number((count / (ms / 1000)).toFixed(2)) : 0, scramble: s.scramble, moves, dnf, moveFormat: NEW_SOLVE_MOVE_FORMAT, solvedAt };
    let resolveSave, rejectSave;
    const savePromise = new Promise((resolve, reject) => { resolveSave = resolve; rejectSave = reject; });
    // A caller may never open the temporary result; avoid an unhandled rejection.
    void savePromise.catch(() => {});
    s.saveWait = { id, promise: savePromise, reject: rejectSave };
    if (s.manual) solve.manual = true;
    if (!s.manual && (calibrated.method === 'cube-calibrated' ? moves.some(move => move.approximate) : s.timingApproximate)) solve.timingApproximate = true;
    const pendingResult = !s.manual && !dnf ? { endedAt: now, extraMoves: [], plus2: false } : null;
    s.pendingResult = pendingResult;
    s.phase = pendingResult ? 'settling' : 'saving';
    setView(v => ({ ...v, phase: s.phase, elapsed: ms, pendingSolve: solve }));
    if (pendingResult) {
      await new Promise(resolve => setTimeout(resolve, Math.max(0, now + POST_SOLVE_PENALTY_MS + POST_SOLVE_PACKET_GRACE_MS - performance.now())));
      if (s.pendingResult !== pendingResult) return;
      if (pendingResult.invalid) {
        s.pendingResult = null; s.phase = 'interrupted'; s.interruptedAt = now; s.needsReset = true;
        rejectSave(new Error('The solve could not be verified.'));
        setView(v => ({ ...v, phase: 'interrupted', pendingSolve: null, interrupted: 'The cube position differs from the recorded moves. The solve cannot be verified.' }));
        return;
      }
      if (pendingResult.plus2) solve.plus2 = true;
      s.phase = 'saving'; setView(v => ({ ...v, phase: 'saving' }));
    }
    try { if (!s.manual) { if (dnf) { try { solve.cases = extractSolveCases(solve); } catch { /* A partial solve may not have complete case data. */ } } else solve.cases = extractSolveCases(solve); } await onSolveRef.current(solve); }
    catch (error) { rejectSave(error); s.phase = 'interrupted'; s.interruptedAt = now; setView(v => ({ ...v, phase: 'interrupted', elapsed: ms, pendingSolve: null, interrupted: `Could not save solve: ${error.message}. Try saving as DNF or discard the attempt.` })); return; }
    resolveSave();
    record('solve_finished', { dnf, plus2: Boolean(solve.plus2), manual: Boolean(s.manual), moveCount: moves.length, durationMs: ms });
    s.postSolveMoves = pendingResult?.extraMoves || null;
    s.phase = 'idle'; s.manual = false; s.dataUncertain = false; setView(v => ({ ...v, phase: 'idle', elapsed: ms, manual: false, pendingSolve: null, lastSolve: solve, interrupted: null }));
    nextScramble();
  }, [nextScramble, record]);
  const resolveInterrupted = useCallback(saveDnf => {
    const s = current.current;
    if (s.phase !== 'interrupted') return;
    s.saveWait?.reject(new Error('The previous solve was not saved.'));
    s.saveWait = null;
    if (saveDnf) { s.phase = 'running'; finish(s.interruptedAt, true); }
    else {
      s.phase = 'idle'; s.moves = []; s.manual = false; s.dataUncertain = false; s.pendingResult = null;
      s.saveWait = null;
      setView(v => ({ ...v, phase: 'idle', elapsed: 0, pendingSolve: null, interrupted: null, manual: false }));
      nextScramble();
    }
  }, [finish, nextScramble]);
  const startManual = useCallback(() => {
    const s = current.current;
    if (statusRef.current !== 'disconnected' || s.phase === 'running' || s.phase === 'settling' || s.phase === 'saving' || s.generating || !s.scramble) return;
    s.manual = true; s.dataUncertain = false; s.start = performance.now(); s.moves = []; s.phase = 'running';
    setView(v => ({ ...v, phase: 'running', elapsed: 0, manual: true, message: '' }));
  }, []);
  const stopManual = useCallback(() => { if (current.current.manual) finish(performance.now()); }, [finish]);
  const applyMove = useCallback((move, now, approximate = false, clocks = {}) => {
    const s = current.current;
    if (!observeCubeMove(s, move, now, moveListeners.current, error => record('visual_listener_error', { error: error?.name || 'Error' }))) return;
    if (s.phase === 'scrambling') {
      s.tracker = advanceScrambleTracker(s.tracker, move, s.facelets);
      if (s.facelets === s.target || describeScramble(s.tracker).complete) armScramble(now);
    } else if (s.phase === 'armed') {
      if (now - s.armedAt < SCRAMBLE_WAIT_MS) {
        clearTimeout(s.armTimer); s.armTimer = null; s.phase = 'correcting'; s.correctionMoves = [move];
        setView(v => ({ ...v, readyToSolve: false }));
        record('early_scramble_move', { move });
        return;
      }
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
      if (now >= s.pendingResult.endedAt && now - s.pendingResult.endedAt <= POST_SOLVE_PENALTY_MS && !s.pendingResult.plus2) {
        s.pendingResult.plus2 = true;
        setView(v => ({ ...v, pendingSolve: v.pendingSolve ? { ...v.pendingSolve, plus2: true } : null }));
      }
    } else if (s.phase === 'running') {
      s.moves.push({ m: move, t: Math.max(0, Math.round(now - s.start)), ...clocks, ...(approximate ? { approximate: true } : {}) });
    }
  }, [armScramble, record]);
  const handleEvent = useCallback(event => {
    const s = current.current;
    if (!event || typeof event !== 'object') { record('invalid_event'); return; }
    if (event.type === 'MOVE') record('move_received', { move: typeof event.move === 'string' ? event.move : typeof event.latestAlgLeaf?.toString === 'function' ? event.latestAlgLeaf.toString() : '', serial: Number.isFinite(event.serial) ? event.serial : null, localTimestamp: Number.isFinite(event.localTimestamp) ? event.localTimestamp : null, cubeTimestamp: Number.isFinite(event.cubeTimestamp) ? event.cubeTimestamp : null });
    else if (event.type === 'FACELETS') record('facelets_received', { serial: Number.isFinite(event.serial) ? event.serial : null, facelets: typeof event.facelets === 'string' && /^[URFDLB]{54}$/.test(event.facelets) ? event.facelets : null, pending: s.pendingMoves?.length || 0, lastSerial: s.lastSerial });
    else if (event.type === 'DISCONNECT' || event.type === 'BATTERY') record(event.type.toLowerCase(), event.type === 'BATTERY' ? { level: Number.isFinite(event.batteryLevel) ? event.batteryLevel : null } : { reason: event.reason || 'bluetooth' });
    if (event.type === 'BATTERY') { setView(v => ({ ...v, battery: event.batteryLevel })); return; }
    if (event.type === 'DISCONNECT') {
      clearTimeout(s.pendingTimer); clearTimeout(s.faceletsTimer); clearTimeout(s.snapshotTimer); s.snapshotTimer = null; s.deferredSnapshot = null; s.resetGeneration = (s.resetGeneration || 0) + 1; s.resetting = false; s.pendingTimer = null; s.pendingMoves = []; s.serials = []; s.lastSerial = null; s.lastMoveAt = 0; s.lastCubeTimestamp = null; s.aheadSince = null; s.connection?.close(event.reason === 'pagehide' ? 'pagehide' : 'disconnect_event'); s.connection = null;
      const interrupted = s.phase === 'running' && !s.manual;
      if (interrupted) { s.interruptedAt = performance.now(); s.phase = 'interrupted'; }
      s.needsReset = true;
      setView(v => ({ ...v, status: 'disconnected', battery: null, ...(interrupted ? { phase: 'interrupted', elapsed: Math.max(0, s.interruptedAt - s.start), interrupted: 'The cube disconnected during your solve. Its final state is unknown.' } : {}), message: 'Cube disconnected. Solve the cube and press Reset after reconnecting.' })); return;
    }
    const clearDeferredSnapshot = () => { clearTimeout(s.snapshotTimer); s.snapshotTimer = null; s.deferredSnapshot = null; };
    const maybeFinish = now => {
      if (s.phase !== 'running' || s.manual || s.needsReset || s.deferredSnapshot || s.pendingMoves?.length) return;
      const solved = Array.from({ length: 6 }, (_, index) => s.facelets.slice(index * 9, index * 9 + 9)).every(face => [...face].every(sticker => sticker === face[4]));
      if (solved && computeMoveCount(s.moves) >= 3) void finish(now);
    };
    const applySnapshot = (snapshot, serial) => {
      const previous = s.facelets;
      const changed = previous !== snapshot;
      s.facelets = snapshot;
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
      if (s.phase === 'scrambling' || s.phase === 'armed') {
        const prefix = s.tracker?.prefixes.lastIndexOf(snapshot) ?? -1;
        if (prefix >= 0 && !s.needsReset) {
          s.tracker = { ...s.tracker, performed: s.tracker.groups.slice(0, prefix).map(group => ({ ...group, turns: { ...group.turns } })) };
          if (snapshot === s.target || describeScramble(s.tracker).complete) { if (s.phase !== 'armed') armScramble(performance.now()); }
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
      if (s.needsReset && !s.dataUncertain && !s.resetting && s.phase === 'scrambling' && snapshot === SOLVED_FACELETS) {
        s.needsReset = false; s.dataUncertain = false; s.serials = []; s.lastMoveAt = 0;
        s.tracker = createScrambleTracker(s.scramble);
      }
      setView(v => ({ ...v, facelets: snapshot, phase: s.phase, scrambleProgress: cubeScrambleProgress(s), ...(s.needsReset ? { message: 'Cube position recovered. Solve the cube and press Reset before continuing.' } : changed ? { message: 'Cube position synchronized.' } : {}) }));
    };
    const reconcileDeferred = () => {
      const snapshot = s.deferredSnapshot;
      if (!snapshot) return;
      const order = compareCubeSerial(snapshot.serial, s.lastSerial);
      if (order === 'ahead' || s.pendingMoves?.length) return;
      clearDeferredSnapshot();
      if (order === 'same' && snapshot.facelets === snapshot.faceletsAtReceipt && compareCubeSerial(snapshot.serial, snapshot.baseSerial) === 'ahead' && (snapshot.serial - snapshot.baseSerial + 256) % 256 === 1) {
        record('facelets_ignored', { reason: 'position_preceded_move', serial: snapshot.serial });
      } else if (order === 'same') applySnapshot(snapshot.facelets, snapshot.serial);
      else record('facelets_ignored', { reason: 'stale_deferred', serial: snapshot.serial });
    };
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
      if (order === 'ahead' || s.pendingMoves?.length) {
        // Position packets can precede their corresponding MOVE notifications.
        // Wait for those moves; never replace their timing with guessed data.
        if (!s.deferredSnapshot || compareCubeSerial(snapshotSerial, s.deferredSnapshot.serial) === 'ahead') s.deferredSnapshot = { facelets: event.facelets, serial: snapshotSerial, faceletsAtReceipt: s.facelets, baseSerial: s.lastSerial };
        record('facelets_deferred', { reason: 'awaiting_moves', serial: snapshotSerial });
        if (!s.snapshotTimer) s.snapshotTimer = setTimeout(() => {
          const pending = s.deferredSnapshot;
          clearDeferredSnapshot();
          if (!pending) return;
          const orderNow = compareCubeSerial(pending.serial, s.lastSerial);
          if (orderNow === 'same' && !s.pendingMoves?.length) { applySnapshot(pending.facelets, pending.serial); maybeFinish(s.lastMoveAt || performance.now()); return; }
          if (orderNow !== 'ahead') return;
          s.dataUncertain = true; s.needsReset = true;
          // The checkpoint already contains all moves up to its serial. Do not
          // apply late buffered notifications to this newer position again.
          clearTimeout(s.pendingTimer); s.pendingTimer = null; s.pendingMoves = []; s.serials = []; s.lastSerial = pending.serial;
          applySnapshot(pending.facelets, pending.serial);
          if (s.phase === 'running' && !s.manual) {
            s.interruptedAt = performance.now(); s.phase = 'interrupted';
            setView(v => ({ ...v, phase: 'interrupted', elapsed: Math.max(0, s.interruptedAt - s.start), interrupted: 'Some cube moves may be missing. The solve cannot be verified.', message: 'Cube position recovered. Solve the cube and press Reset before continuing.' }));
          } else setView(v => ({ ...v, message: 'Cube position recovered, but some moves are missing. Solve the cube and press Reset.' }));
          record('facelets_gap_timeout', { serial: pending.serial, lastSerial: s.lastSerial });
        }, 1500);
        return;
      }
      // Without a sequence number a changed snapshot cannot safely be ordered
      // against moves already received. A first position is still useful.
      if (order === 'unknown' && s.lastMoveAt && event.facelets !== s.facelets) {
        record('facelets_ignored', { reason: 'unknown_order' }); return;
      }
      applySnapshot(event.facelets, snapshotSerial);
      maybeFinish(s.lastMoveAt || performance.now());
      return;
    }
    if (event.type !== 'MOVE') return;
    const rawMove = event.move || event.latestAlgLeaf?.toString();
    const move = normalizeCubeEventMove(rawMove);
    if (!move) { record('move_rejected', { reason: 'unsupported_notation', move: typeof rawMove === 'string' ? rawMove : '' }); return; }
    const processMove = (item) => {
      const timing = moveEventTime(item, item.at, s.lastMoveAt, s.lastCubeTimestamp);
      const recoveredDuringSolve = timing.approximate && (s.phase === 'armed' || s.phase === 'running');
      if (recoveredDuringSolve) s.timingApproximate = true;
      s.lastCubeTimestamp = timing.cubeTime;
      if (item.serial !== null) {
        s.serials.push(item.serial); if (s.serials.length > 32) s.serials.shift();
        s.lastSerial = item.serial;
      }
      record('move_processed', { move: item.move, serial: item.serial, recovered: item.recovered, needsReset: Boolean(s.needsReset) });
      applyMove(item.move, timing.at, timing.approximate, { localTimestamp: Number.isFinite(item.localTimestamp) ? item.localTimestamp : null, cubeTimestamp: Number.isFinite(item.cubeTimestamp) ? item.cubeTimestamp : null });
      reconcileDeferred();
      maybeFinish(timing.at);
      setView(v => ({ ...v, facelets: s.facelets, phase: s.phase, lastMoveAt: s.lastMoveAt, scrambleProgress: cubeScrambleProgress(s), ...(recoveredDuringSolve ? { message: 'A move was recovered by the cube, but its timing may be inaccurate.' } : {}) }));
      scheduleFaceletsRefresh(s, 'after_move');
    };
    const serial = cubeSerial(event.serial);
    const item = { move, serial, at: performance.now(), recovered: !Number.isFinite(event.localTimestamp), localTimestamp: event.localTimestamp, cubeTimestamp: event.cubeTimestamp };
    // During recovery show incoming moves, but do not advance scramble or timer.
    if (s.needsReset || s.phase === 'interrupted') {
      if (serial !== null && s.lastSerial !== null && compareCubeSerial(serial, s.lastSerial) !== 'ahead') {
        record('move_rejected', { reason: 'stale_during_recovery', move, serial, lastSerial: s.lastSerial }); return;
      }
      processMove(item); return;
    }
    if (serial === null) { processMove(item); return; }
    if (s.serials.includes(serial) || s.pendingMoves?.some(pending => pending.serial === serial)) { record('move_rejected', { reason: 'duplicate_serial', move, serial, lastSerial: s.lastSerial }); return; }
    const modulus = 256;
    const distance = s.lastSerial === null ? 1 : (serial - s.lastSerial + modulus) % modulus;
    if (distance === 0 || distance > modulus / 2) { record('move_rejected', { reason: 'stale_serial', move, serial, lastSerial: s.lastSerial, distance }); return; }
    if (distance > 1) {
      record('move_queued', { move, serial, lastSerial: s.lastSerial, distance });
      (s.pendingMoves ||= []).push(item);
      if (!s.pendingTimer) s.pendingTimer = setTimeout(() => {
        s.pendingTimer = null;
        s.dataUncertain = true;
        record('move_gap_timeout', { lastSerial: s.lastSerial, pending: s.pendingMoves.length });
        const pending = s.pendingMoves.splice(0).sort((a, b) => ((a.serial - s.lastSerial + modulus) % modulus) - ((b.serial - s.lastSerial + modulus) % modulus));
        pending.forEach(processMove);
        setView(v => ({ ...v, message: 'A cube move may have been missed. The solve cannot be verified; solve the cube and press Reset.' }));
      }, 1500);
      return;
    }
    processMove(item);
    while (s.pendingMoves?.length) {
      const next = s.pendingMoves.findIndex(pending => (pending.serial - s.lastSerial + modulus) % modulus === 1);
      if (next < 0) break;
      processMove(s.pendingMoves.splice(next, 1)[0]);
    }
    if (!s.pendingMoves?.length) { if (s.pendingTimer) record('move_gap_resolved', { lastSerial: s.lastSerial }); clearTimeout(s.pendingTimer); s.pendingTimer = null; }
  }, [applyMove, armScramble, finish, record]);
  useEffect(() => {
    // When the document is being left or placed in the back-forward cache,
    // timers may stop entirely. Release a live connection while still able to.
    const onPageHide = () => {
      connectAttempt.current++;
      if (current.current.connection) handleEvent({ type: 'DISCONNECT', reason: 'pagehide' });
      else setView(v => v.status === 'connecting' ? { ...v, status: 'disconnected' } : v);
    };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, [handleEvent]);
  const connect = useCallback(async (options = {}) => {
    if (current.current.connection) return;
    const attempt = ++connectAttempt.current;
    record('connect_requested');
    setView(v => ({ ...v, status: 'connecting', message: '' }));
    const safeHandleEvent = event => {
      try { handleEvent(event); }
      catch (error) { current.current.dataUncertain = true; record('event_handler_error', { eventType: typeof event?.type === 'string' ? event.type : 'unknown', error: error?.name || 'Error' }); setView(v => ({ ...v, message: 'A cube event could not be processed. Solve the cube and press Reset.' })); }
    };
    try {
      const connection = await connectCube(safeHandleEvent, { ...options, onDiagnostic: record, isSolving: () => ['running', 'settling', 'saving'].includes(current.current.phase) });
      if (attempt !== connectAttempt.current) { connection.close('pagehide'); return; }
      current.current.connection = connection; record('connect_success'); setView(v => ({ ...v, status: 'connected', deviceName: connection?.deviceName || '' }));
    }
    catch (error) { if (attempt !== connectAttempt.current) return; record('connect_failed', { error: error?.name || 'Error' }); setView(v => ({ ...v, status: 'disconnected', message: error.message })); }
  }, [handleEvent, connectCube, record]);
  const disconnect = useCallback((reason = 'user') => { const s = current.current; record('disconnect_requested', { reason }); clearTimeout(s.faceletsTimer); clearTimeout(s.pendingTimer); clearTimeout(s.snapshotTimer); s.snapshotTimer = null; s.deferredSnapshot = null; s.resetGeneration = (s.resetGeneration || 0) + 1; s.resetting = false; s.pendingTimer = null; s.pendingMoves = []; s.serials = []; s.lastSerial = null; s.lastMoveAt = 0; s.lastCubeTimestamp = null; if (s.connection) s.needsReset = true; s.connection?.close(reason); s.connection = null; setView(v => ({ ...v, status: 'disconnected', battery: null })); }, [record]);
  const reset = useCallback(async () => {
    const s = current.current;
    record('reset_requested');
    if (s.resetting || s.phase === 'settling' || s.phase === 'saving' || s.phase === 'interrupted') return;
    if (s.phase === 'running') {
      s.interruptedAt = performance.now(); s.phase = 'interrupted'; s.needsReset = !s.manual;
      setView(v => ({ ...v, phase: 'interrupted', elapsed: Math.max(0, s.interruptedAt - s.start), interrupted: 'The solve was interrupted by a reset.' }));
      return;
    }
    clearTimeout(s.armTimer); clearTimeout(s.pendingTimer); clearTimeout(s.faceletsTimer); clearTimeout(s.snapshotTimer); s.armTimer = null; s.correctionMoves = []; s.pendingResult = null; s.postSolveMoves = null; s.snapshotTimer = null; s.deferredSnapshot = null; s.pendingTimer = null; s.pendingMoves = [];
    const connection = s.connection;
    const generation = s.resetGeneration = (s.resetGeneration || 0) + 1;
    s.resetting = Boolean(connection);
    s.facelets = SOLVED_FACELETS; s.phase = 'scrambling'; s.moves = []; s.serials = []; s.lastSerial = null; s.lastMoveAt = 0; s.lastCubeTimestamp = null; s.aheadSince = null; if (connection) s.needsReset = true; s.dataUncertain = false; s.timingApproximate = false; s.tracker = createScrambleTracker(s.scramble);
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
    return () => { connectAttempt.current++; clearTimeout(current.current.armTimer); clearTimeout(current.current.faceletsTimer); clearTimeout(current.current.pendingTimer); clearTimeout(current.current.snapshotTimer); current.current.resetGeneration = (current.current.resetGeneration || 0) + 1; current.current.connection?.close('app_unmount'); current.current.connection = null; };
  }, [nextScramble]);
  useEffect(() => {
    if (view.phase !== 'running') return;
    let frame;
    const tick = () => { setView(v => ({ ...v, elapsed: performance.now() - current.current.start })); frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [view.phase]);
  return { ...view, connect, disconnect, reset, nextScramble, previousScramble, reuseScramble, subscribeMoves, getDiagnostics, clearDiagnostics, startManual, stopManual, resolveInterrupted, waitForSave, markDnf: () => finish(performance.now(), true) };
}
