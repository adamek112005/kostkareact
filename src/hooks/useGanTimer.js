import { useCallback, useEffect, useRef, useState } from 'react';
import { connectGan } from '../services/ganCube.js';
import { applyFaceletMove, computeMoveCount, extractSolveCases, inferMissingMoves, SOLVED_FACELETS } from '../domain/cubeEngine.js';
import { generateScramble, scrambleState } from '../domain/scramble.js';

export function useGanTimer(onSolve) {
  const [view, setView] = useState({ status: 'disconnected', battery: null, facelets: SOLVED_FACELETS, phase: 'idle', elapsed: 0, scramble: '', message: '' });
  const current = useRef({ connection: null, facelets: SOLVED_FACELETS, phase: 'idle', moves: [], scramble: '', target: null, start: 0, serials: [], lastSerial: null, lastMoveAt: 0, history: [], index: -1 });
  const onSolveRef = useRef(onSolve);
  onSolveRef.current = onSolve;

  const chooseScramble = useCallback(scramble => {
    const s = current.current;
    s.scramble = scramble; s.target = scrambleState(scramble); s.phase = 'scrambling'; s.moves = [];
    setView(v => ({ ...v, scramble, phase: 'scrambling', elapsed: 0, message: '' }));
  }, []);
  const nextScramble = useCallback(async () => {
    const s = current.current;
    if (s.index + 1 < s.history.length) { s.index++; chooseScramble(s.history[s.index]); return; }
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
  const finish = useCallback((now, dnf = false) => {
    const s = current.current;
    if (s.phase !== 'running') return;
    const ms = Math.max(0, Math.round(now - s.start));
    const moves = s.moves.map(({ m, t }) => ({ m, t }));
    const count = computeMoveCount(moves);
    const solve = { id: Date.now(), time: Number((ms / 1000).toFixed(2)), ms, count, tps: ms ? Number((count / (ms / 1000)).toFixed(2)) : 0, scramble: s.scramble, moves, dnf };
    try { solve.cases = extractSolveCases(solve); onSolveRef.current(solve); }
    catch (error) { s.phase = 'idle'; setView(v => ({ ...v, phase: 'idle', elapsed: ms, message: `Nie udało się zapisać wyniku: ${error.message}` })); return; }
    s.phase = 'idle'; setView(v => ({ ...v, phase: 'idle', elapsed: ms }));
    nextScramble();
  }, [nextScramble]);
  const handleEvent = useCallback(event => {
    const s = current.current;
    if (event.type === 'BATTERY') { setView(v => ({ ...v, battery: event.batteryLevel })); return; }
    if (event.type === 'DISCONNECT') { s.connection?.close(); s.connection = null; setView(v => ({ ...v, status: 'disconnected', battery: null })); return; }
    if (event.type === 'FACELETS' && typeof event.facelets === 'string' && event.facelets.length === 54) {
      if (event.facelets === s.facelets || s.phase === 'idle') {
        s.facelets = event.facelets;
        if (s.phase === 'scrambling' && s.facelets === s.target) s.phase = 'armed';
        setView(v => ({ ...v, facelets: s.facelets, phase: s.phase }));
      }
      else if (typeof event.serial === 'number' && s.lastSerial !== null) {
        const modulus = event.serial > 255 || s.lastSerial > 255 ? 65536 : 256;
        const missing = (event.serial - s.lastSerial + modulus) % modulus;
        const inferred = inferMissingMoves(s.facelets, event.facelets, missing);
        if (inferred) {
          for (const move of inferred) {
            s.facelets = applyFaceletMove(s.facelets, move);
            if (s.phase === 'running') s.moves.push({ m: move, t: Math.round(performance.now() - s.start) });
          }
          s.lastSerial = event.serial;
          if (s.phase === 'scrambling' && s.facelets === s.target) s.phase = 'armed';
          if (s.phase === 'running' && s.facelets === SOLVED_FACELETS && computeMoveCount(s.moves) >= 3) finish(performance.now());
          setView(v => ({ ...v, facelets: s.facelets, phase: s.phase, message: '' }));
        } else if (performance.now() - s.lastMoveAt > 300) setView(v => ({ ...v, message: 'Stan kostki nie zgadza się z aplikacją. Ułóż kostkę i wybierz Reset.' }));
      }
      return;
    }
    if (event.type !== 'MOVE') return;
    const move = event.move || event.latestAlgLeaf?.toString();
    if (!move || !/^[URFDLB](2|')?$/.test(move)) return;
    if (typeof event.serial === 'number') {
      if (s.serials.includes(event.serial)) return;
      s.serials.push(event.serial); if (s.serials.length > 32) s.serials.shift();
      s.lastSerial = event.serial;
    }
    const now = performance.now();
    s.lastMoveAt = now;
    s.facelets = applyFaceletMove(s.facelets, move);
    if (s.phase === 'scrambling' && s.facelets === s.target) s.phase = 'armed';
    else if (s.phase === 'armed') { s.phase = 'running'; s.start = now; s.moves = [{ m: move, t: 0 }]; }
    else if (s.phase === 'running') {
      s.moves.push({ m: move, t: Math.round(now - s.start) });
      if (s.facelets === SOLVED_FACELETS && computeMoveCount(s.moves) >= 3) finish(now);
    }
    setView(v => ({ ...v, facelets: s.facelets, phase: s.phase }));
    clearTimeout(s.faceletsTimer);
    s.faceletsTimer = setTimeout(() => { s.connection?.send('REQUEST_FACELETS').catch(console.error); }, 100);
  }, [finish]);
  const connect = useCallback(async () => {
    if (current.current.connection) return;
    setView(v => ({ ...v, status: 'connecting', message: '' }));
    try { current.current.connection = await connectGan(handleEvent); setView(v => ({ ...v, status: 'connected' })); }
    catch (error) { setView(v => ({ ...v, status: 'disconnected', message: error.message })); }
  }, [handleEvent]);
  const disconnect = useCallback(() => { clearTimeout(current.current.faceletsTimer); current.current.connection?.close(); current.current.connection = null; setView(v => ({ ...v, status: 'disconnected', battery: null })); }, []);
  const reset = useCallback(async () => {
    const s = current.current;
    s.facelets = SOLVED_FACELETS; s.phase = 'scrambling'; s.moves = []; s.serials = []; s.lastSerial = null;
    setView(v => ({ ...v, facelets: SOLVED_FACELETS, phase: 'scrambling', elapsed: 0, message: '' }));
    try { await s.connection?.send('REQUEST_RESET'); await s.connection?.send('REQUEST_FACELETS'); }
    catch (error) { setView(v => ({ ...v, message: error.message })); }
  }, []);
  useEffect(() => {
    if (!current.current.initialized) { current.current.initialized = true; nextScramble(); }
    return () => { clearTimeout(current.current.faceletsTimer); current.current.connection?.close(); current.current.connection = null; };
  }, [nextScramble]);
  useEffect(() => {
    if (view.phase !== 'running') return;
    let frame;
    const tick = () => { setView(v => ({ ...v, elapsed: performance.now() - current.current.start })); frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [view.phase]);
  return { ...view, connect, disconnect, reset, nextScramble, previousScramble, reuseScramble, markDnf: () => finish(performance.now(), true) };
}
