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

export function useGanTimer(onSolve, connectCube = connectGan) {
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
  onSolveRef.current = onSolve;
  const subscribeMoves = useCallback(listener => { moveListeners.current.add(listener); return () => moveListeners.current.delete(listener); }, []);

  const chooseScramble = useCallback(scramble => {
    const s = current.current;
    s.scramble = scramble; s.target = scrambleState(scramble); s.tracker = createScrambleTracker(scramble); s.phase = 'scrambling'; s.moves = []; s.generating = false; s.timingApproximate = false;
    setView(v => ({ ...v, scramble, scrambleProgress: describeScramble(s.tracker), phase: 'scrambling', generating: false, message: s.needsReset ? 'Solve the cube and press Reset after reconnecting before using it again.' : '' }));
    if (s.needsReset && s.connection) void s.connection.send('REQUEST_FACELETS', { reason: 'scramble_sync' }).catch(() => {});
  }, []);
  const nextScramble = useCallback(async () => {
    const s = current.current;
    if (s.index + 1 < s.history.length) { s.index++; chooseScramble(s.history[s.index]); return; }
    s.generating = true; setView(v => ({ ...v, generating: true }));
    const scramble = await generateScramble();
    s.history.push(scramble); s.index = s.history.length - 1; chooseScramble(scramble);
  }, [chooseScramble]);
  const previousScramble = useCallback(() => {
    const s = current.current;
    if (s.index > 0) { s.index--; chooseScramble(s.history[s.index]); }
  }, [chooseScramble]);
  const reuseScramble = useCallback(scramble => {
    if (!scramble?.trim()) return;
    const s = current.current;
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
    const moves = calibrated.moves;
    const count = computeMoveCount(moves);
    // Independent devices can finish in the same millisecond; unique IDs
    // prevent one result overwriting another during synchronization.
    const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const solve = { id, time: Number((ms / 1000).toFixed(2)), ms, count, tps: ms ? Number((count / (ms / 1000)).toFixed(2)) : 0, scramble: s.scramble, moves, dnf };
    if (s.manual) solve.manual = true;
    if (!s.manual) solve.timingMethod = calibrated.method;
    if (!s.manual && (calibrated.method === 'cube-calibrated' ? moves.some(move => move.approximate) : s.timingApproximate)) solve.timingApproximate = true;
    s.phase = 'saving';
    setView(v => ({ ...v, phase: 'saving', elapsed: ms }));
    try { if (!s.manual) { if (dnf) { try { solve.cases = extractSolveCases(solve); } catch { /* A partial solve may not have complete case data. */ } } else solve.cases = extractSolveCases(solve); } await onSolveRef.current(solve); }
    catch (error) { s.phase = 'interrupted'; s.interruptedAt = now; setView(v => ({ ...v, phase: 'interrupted', elapsed: ms, interrupted: `Could not save solve: ${error.message}. Try saving as DNF or discard the attempt.` })); return; }
    record('solve_finished', { dnf, manual: Boolean(s.manual), moveCount: moves.length, durationMs: ms });
    s.phase = 'idle'; s.manual = false; s.dataUncertain = false; setView(v => ({ ...v, phase: 'idle', elapsed: ms, manual: false, lastSolve: solve, interrupted: null }));
    nextScramble();
  }, [nextScramble, record]);
  const resolveInterrupted = useCallback(saveDnf => {
    const s = current.current;
    if (s.phase !== 'interrupted') return;
    if (saveDnf) { s.phase = 'running'; finish(s.interruptedAt, true); }
    else {
      s.phase = 'idle'; s.moves = []; s.manual = false; s.dataUncertain = false;
      setView(v => ({ ...v, phase: 'idle', elapsed: 0, interrupted: null, manual: false }));
      nextScramble();
    }
  }, [finish, nextScramble]);
  const startManual = useCallback(() => {
    const s = current.current;
    if (statusRef.current !== 'disconnected' || s.phase === 'running' || s.phase === 'saving' || s.generating || !s.scramble) return;
    s.manual = true; s.dataUncertain = false; s.start = performance.now(); s.moves = []; s.phase = 'running';
    setView(v => ({ ...v, phase: 'running', elapsed: 0, manual: true, message: '' }));
  }, []);
  const stopManual = useCallback(() => { if (current.current.manual) finish(performance.now()); }, [finish]);
  const applyMove = useCallback((move, now, approximate = false, clocks = {}) => {
    const s = current.current;
    if (!observeCubeMove(s, move, now, moveListeners.current, error => record('visual_listener_error', { error: error?.name || 'Error' }))) return;
    if (s.phase === 'scrambling') {
      s.tracker = advanceScrambleTracker(s.tracker, move, s.facelets);
      if (s.facelets === s.target || describeScramble(s.tracker).complete) s.phase = 'armed';
    } else if (s.phase === 'armed') {
      s.phase = 'running'; s.start = now; s.moves = [{ m: move, t: 0, ...clocks, ...(approximate ? { approximate: true } : {}) }];
      record('solve_started', { move });
    } else if (s.phase === 'running') {
      s.moves.push({ m: move, t: Math.max(0, Math.round(now - s.start)), ...clocks, ...(approximate ? { approximate: true } : {}) });
      const solved = Array.from({ length: 6 }, (_, index) => s.facelets.slice(index * 9, index * 9 + 9)).every(face => [...face].every(sticker => sticker === face[4]));
      if (solved && computeMoveCount(s.moves) >= 3) finish(now);
    }
  }, [finish, record]);
  const handleEvent = useCallback(event => {
    const s = current.current;
    if (!event || typeof event !== 'object') { record('invalid_event'); return; }
    if (event.type === 'MOVE') record('move_received', { move: typeof event.move === 'string' ? event.move : typeof event.latestAlgLeaf?.toString === 'function' ? event.latestAlgLeaf.toString() : '', serial: Number.isFinite(event.serial) ? event.serial : null, localTimestamp: Number.isFinite(event.localTimestamp) ? event.localTimestamp : null, cubeTimestamp: Number.isFinite(event.cubeTimestamp) ? event.cubeTimestamp : null });
    else if (event.type === 'FACELETS') record('facelets_received', { serial: Number.isFinite(event.serial) ? event.serial : null, facelets: typeof event.facelets === 'string' && /^[URFDLB]{54}$/.test(event.facelets) ? event.facelets : null, pending: s.pendingMoves?.length || 0, lastSerial: s.lastSerial });
    else if (event.type === 'DISCONNECT' || event.type === 'BATTERY') record(event.type.toLowerCase(), event.type === 'BATTERY' ? { level: Number.isFinite(event.batteryLevel) ? event.batteryLevel : null } : { reason: event.reason || 'bluetooth' });
    if (event.type === 'BATTERY') { setView(v => ({ ...v, battery: event.batteryLevel })); return; }
    if (event.type === 'DISCONNECT') {
      clearTimeout(s.pendingTimer); clearTimeout(s.faceletsTimer); s.pendingTimer = null; s.pendingMoves = []; s.serials = []; s.lastSerial = null; s.lastMoveAt = 0; s.lastCubeTimestamp = null; s.aheadSince = null; s.connection?.close(event.reason === 'pagehide' ? 'pagehide' : 'disconnect_event'); s.connection = null;
      const interrupted = s.phase === 'running' && !s.manual;
      if (interrupted) { s.interruptedAt = performance.now(); s.phase = 'interrupted'; }
      s.needsReset = true;
      setView(v => ({ ...v, status: 'disconnected', battery: null, ...(interrupted ? { phase: 'interrupted', elapsed: Math.max(0, s.interruptedAt - s.start), interrupted: 'The cube disconnected during your solve. Its final state is unknown.' } : {}), message: 'Cube disconnected. Solve the cube and press Reset after reconnecting.' })); return;
    }
    if (event.type === 'FACELETS' && typeof event.facelets === 'string' && event.facelets.length === 54) {
      const snapshotSerial = cubeSerial(event.serial);
      if (s.needsReset) {
        s.facelets = event.facelets;
        const freshSnapshot = !s.lastMoveAt || (snapshotSerial !== null && snapshotSerial === s.lastSerial);
        if (!s.resetting && s.phase === 'scrambling' && freshSnapshot && event.facelets === SOLVED_FACELETS) {
          s.needsReset = false; s.dataUncertain = false; s.serials = [];
          s.lastSerial = snapshotSerial; s.lastMoveAt = 0;
          s.tracker = createScrambleTracker(s.scramble);
          setView(v => ({ ...v, facelets: s.facelets, scrambleProgress: describeScramble(s.tracker), message: 'Cube synchronized. Follow the scramble.' }));
        } else setView(v => ({ ...v, facelets: s.facelets }));
        return;
      }
      if (s.pendingMoves?.length) { record('facelets_deferred', { reason: 'pending_moves', serial: snapshotSerial }); return; }
      if (shouldRebaseInitialSerial(s, event.facelets, snapshotSerial, SOLVED_FACELETS)) {
        record('initial_serial_rebased', { previousSerial: s.lastSerial, serial: snapshotSerial });
        s.lastSerial = snapshotSerial;
        s.aheadSince = null;
      }
      if (event.facelets === s.facelets || s.phase === 'idle' || (s.lastSerial === null && !s.lastMoveAt)) {
        s.facelets = event.facelets;
        s.aheadSince = null;
        if (snapshotSerial !== null && s.lastSerial === null) s.lastSerial = snapshotSerial;
        if (s.phase === 'scrambling' && s.facelets === s.target) s.phase = 'armed';
        setView(v => ({ ...v, facelets: s.facelets, phase: s.phase }));
      }
      else if (snapshotSerial !== null && s.lastSerial !== null) {
        const order = compareCubeSerial(snapshotSerial, s.lastSerial);
        record('facelets_mismatch', { order, serial: snapshotSerial, lastSerial: s.lastSerial });
        if (order === 'ahead') {
          // A snapshot can arrive before the library delivers recovered moves.
          // Never invent moves or advance the move counter from that snapshot.
          s.aheadSince ??= performance.now();
          if (performance.now() - s.aheadSince > 1500) setView(v => ({ ...v, message: 'Waiting for cube moves to synchronize. If this continues, solve the cube and press Reset.' }));
          scheduleFaceletsRefresh(s, 'mismatch');
        } else if (order === 'same' && performance.now() - s.lastMoveAt > 300) {
          s.dataUncertain = true;
          setView(v => ({ ...v, message: 'Cube state does not match the app. Solve the cube and press Reset.' }));
        }
      }
      return;
    }
    if (event.type !== 'MOVE') return;
    const rawMove = event.move || event.latestAlgLeaf?.toString();
    const move = normalizeCubeEventMove(rawMove);
    if (!move) { record('move_rejected', { reason: 'unsupported_notation', move: typeof rawMove === 'string' ? rawMove : '' }); return; }
    const processMove = (item) => {
      const recoveredDuringSolve = item.recovered && (s.phase === 'armed' || s.phase === 'running');
      const timing = moveEventTime(item, item.at, s.lastMoveAt, s.lastCubeTimestamp);
      if (recoveredDuringSolve) s.timingApproximate = true;
      s.lastCubeTimestamp = timing.cubeTime;
      if (item.serial !== null) {
        s.serials.push(item.serial); if (s.serials.length > 32) s.serials.shift();
        s.lastSerial = item.serial;
      }
      record('move_processed', { move: item.move, serial: item.serial, recovered: item.recovered, needsReset: Boolean(s.needsReset) });
      applyMove(item.move, timing.at, item.recovered, { localTimestamp: Number.isFinite(item.localTimestamp) ? item.localTimestamp : null, cubeTimestamp: Number.isFinite(item.cubeTimestamp) ? item.cubeTimestamp : null });
      setView(v => ({ ...v, facelets: s.facelets, phase: s.phase, lastMoveAt: s.lastMoveAt, scrambleProgress: describeScramble(s.tracker), ...(recoveredDuringSolve ? { message: 'A move was recovered by the cube, but its timing may be inaccurate.' } : {}) }));
      scheduleFaceletsRefresh(s, 'after_move');
    };
    const serial = cubeSerial(event.serial);
    const item = { move, serial, at: performance.now(), recovered: event.localTimestamp === null, localTimestamp: event.localTimestamp, cubeTimestamp: event.cubeTimestamp };
    // During recovery show incoming moves, but do not advance scramble or timer.
    if (s.needsReset || s.phase === 'interrupted') { processMove(item); return; }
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
  }, [applyMove, record]);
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
      const connection = await connectCube(safeHandleEvent, { ...options, onDiagnostic: record });
      if (attempt !== connectAttempt.current) { connection.close('pagehide'); return; }
      current.current.connection = connection; record('connect_success'); setView(v => ({ ...v, status: 'connected', deviceName: connection?.deviceName || '' }));
    }
    catch (error) { if (attempt !== connectAttempt.current) return; record('connect_failed', { error: error?.name || 'Error' }); setView(v => ({ ...v, status: 'disconnected', message: error.message })); }
  }, [handleEvent, connectCube, record]);
  const disconnect = useCallback((reason = 'user') => { const s = current.current; record('disconnect_requested', { reason }); clearTimeout(s.faceletsTimer); clearTimeout(s.pendingTimer); s.pendingTimer = null; s.pendingMoves = []; s.serials = []; s.lastSerial = null; s.lastMoveAt = 0; s.lastCubeTimestamp = null; if (s.connection) s.needsReset = true; s.connection?.close(reason); s.connection = null; setView(v => ({ ...v, status: 'disconnected', battery: null })); }, [record]);
  const reset = useCallback(async () => {
    const s = current.current;
    record('reset_requested');
    clearTimeout(s.pendingTimer); s.pendingTimer = null; s.pendingMoves = [];
    const connection = s.connection;
    s.resetting = Boolean(connection);
    s.facelets = SOLVED_FACELETS; s.phase = 'scrambling'; s.moves = []; s.serials = []; s.lastSerial = null; s.lastMoveAt = 0; s.lastCubeTimestamp = null; s.aheadSince = null; if (connection) s.needsReset = true; s.dataUncertain = false; s.timingApproximate = false; s.tracker = createScrambleTracker(s.scramble);
    setView(v => ({ ...v, facelets: SOLVED_FACELETS, phase: 'scrambling', scrambleProgress: describeScramble(s.tracker), elapsed: 0, lastSolve: null, message: s.needsReset ? 'Solve the cube and press Reset after reconnecting before using it again.' : '' }));
    let timeout;
    try { if (connection) await Promise.race([connection.send('REQUEST_RESET', { reason: 'reset' }), new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('The cube did not respond')), 3000); })]); if (connection && s.connection === connection) { if (s.lastMoveAt) { setView(v => ({ ...v, message: 'Cube moved during reset. Solve it and press Reset again.' })); } else { s.needsReset = false; setView(v => ({ ...v, message: '' })); void connection.send('REQUEST_FACELETS', { reason: 'reset' }).catch(() => setView(v => ({ ...v, message: 'Could not refresh the cube state. Try Reset again.' }))); } } }
    catch (error) { setView(v => ({ ...v, message: `Reset failed: ${error.message}. Please try again.` })); }
    finally { clearTimeout(timeout); s.resetting = false; }
  }, [record]);
  useEffect(() => {
    if (!current.current.initialized) { current.current.initialized = true; nextScramble(); }
    return () => { connectAttempt.current++; clearTimeout(current.current.faceletsTimer); clearTimeout(current.current.pendingTimer); current.current.connection?.close('app_unmount'); current.current.connection = null; };
  }, [nextScramble]);
  useEffect(() => {
    if (view.phase !== 'running') return;
    let frame;
    const tick = () => { setView(v => ({ ...v, elapsed: performance.now() - current.current.start })); frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [view.phase]);
  return { ...view, connect, disconnect, reset, nextScramble, previousScramble, reuseScramble, subscribeMoves, getDiagnostics, clearDiagnostics, startManual, stopManual, resolveInterrupted, markDnf: () => finish(performance.now(), true) };
}
