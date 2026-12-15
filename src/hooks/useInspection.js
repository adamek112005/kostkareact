import { useCallback, useEffect, useRef, useState } from 'react';

const INSPECTION_MS = 15_000;

// Uses a monotonic clock so a throttled background tab cannot extend inspection.
export function inspectionRemaining(startedAt, now) {
  return Math.max(0, INSPECTION_MS - Math.max(0, now - startedAt));
}

export function useInspection(enabled, timer) {
  const [startedAt, setStartedAt] = useState(null);
  const [now, setNow] = useState(0);
  const lastScramble = useRef(timer.scramble);
  const reset = useCallback(() => setStartedAt(null), []);
  const start = useCallback(() => {
    const time = performance.now();
    setNow(time);
    setStartedAt(time);
  }, []);

  useEffect(() => {
    if (timer.scramble !== lastScramble.current) {
      lastScramble.current = timer.scramble;
      reset();
    }
  }, [timer.scramble, reset]);

  useEffect(() => { reset(); }, [timer.status, reset]);

  useEffect(() => {
    if (!enabled || timer.phase === 'running' || timer.phase === 'interrupted') { reset(); return; }
    if (timer.status === 'connected') {
      if (timer.phase === 'armed' && timer.readyToSolve) {
        if (startedAt === null) start();
      } else reset();
    }
  }, [enabled, timer.status, timer.phase, timer.readyToSolve, startedAt, start, reset]);

  useEffect(() => {
    if (startedAt === null) return;
    const update = () => setNow(performance.now());
    const interval = setInterval(update, 100);
    document.addEventListener('visibilitychange', update);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', update); };
  }, [startedAt]);

  return { active: enabled && startedAt !== null && timer.phase !== 'running', remaining: startedAt === null ? INSPECTION_MS : inspectionRemaining(startedAt, now), start, reset };
}
