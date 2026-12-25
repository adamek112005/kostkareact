import { useCallback, useEffect, useRef, useState } from 'react';
import { lazy, Suspense } from 'react';
const Cube3D = lazy(() => import('./Cube3D.jsx'));
import { launchDuration, launchReplay, launchStart } from '../domain/launchReplay.js';
import { SOLVED_FACELETS } from '../domain/cubeEngine.js';

const launchAngle = { x: -25, y: -27 };
const MAX_PLAYBACK_MS = 4400;
const MAX_STARTUP_MS = 6500;
const READY_HOLD_MS = 280;

export default function LaunchScreen({ ready, onComplete, cubertFace, cubertMouthAnimations }) {
  const [reducedMotion] = useState(() => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  const [playingIndex, setPlayingIndex] = useState(-1);
  const [finished, setFinished] = useState(false);
  const listener = useRef(null);
  const index = useRef(0);
  const complete = useCallback(() => setFinished(true), []);
  const subscribeMoves = useCallback(callback => {
    listener.current = callback;
    return () => { if (listener.current === callback) listener.current = null; };
  }, []);

  const playTurn = useCallback(() => {
    const step = launchReplay[index.current];
    if (!step) { complete(); return; }
    if (!listener.current) return;
    setPlayingIndex(index.current);
    listener.current(step);
  }, [complete]);
  const finishTurn = useCallback(() => {
    if (index.current >= launchReplay.length) return;
    index.current++;
    playTurn();
  }, [playTurn]);

  useEffect(() => {
    if (reducedMotion) { complete(); return; }
    const startTimer = setInterval(() => {
      if (!listener.current) return;
      clearInterval(startTimer);
      playTurn();
    }, 100);
    const fallbackTimer = setTimeout(complete, MAX_PLAYBACK_MS);
    return () => { clearInterval(startTimer); clearTimeout(fallbackTimer); };
  }, [reducedMotion, playTurn, complete]);
  useEffect(() => {
    const timer = setTimeout(onComplete, MAX_STARTUP_MS);
    return () => clearTimeout(timer);
  }, [onComplete]);
  useEffect(() => {
    if (!finished || !ready) return;
    const timer = setTimeout(onComplete, reducedMotion ? 0 : READY_HOLD_MS);
    return () => clearTimeout(timer);
  }, [finished, onComplete, ready, reducedMotion]);

  const currentTurn = launchReplay[playingIndex];
  const done = finished && ready;
  const fraction = done ? 1 : Math.min(.95, (currentTurn?.endMs ?? 0) / launchDuration);
  return <section className="launch-screen" data-cubert-face={cubertFace} data-cubert-mouth-animations={cubertMouthAnimations} aria-label="Cubert loading screen">
    <div className="launch-content">
      <div className="launch-dial">
        <svg viewBox="0 0 280 280" aria-hidden="true">
          <circle cx="140" cy="140" r="132" stroke="var(--border)" strokeWidth="4" />
          <circle cx="140" cy="140" r="120" stroke="var(--subtle)" opacity=".55"
            pathLength="360" strokeDasharray=".6 5.4" strokeWidth="5" />
          <circle className="launch-arc" cx="140" cy="140" r="132" transform="rotate(-90 140 140)"
            pathLength="100" strokeDasharray="100" strokeDashoffset={100 * (1 - fraction)}
            style={{ transitionDuration: reducedMotion ? '0ms' : (done ? 140 : currentTurn?.durationMs ?? 0) + 'ms' }} />
        </svg>
      <Suspense fallback={null}><Cube3D
        key={finished ? 'solved' : 'playing'}
        facelets={finished || reducedMotion ? SOLVED_FACELETS : launchStart}
        subscribeMoves={subscribeMoves}
        texture="cubert"
        mood={finished && !reducedMotion ? 'excited' : 'happy'}
        initialRotation={launchAngle}
        interactive={false}
        replay
        onTurnComplete={finishTurn}
      /></Suspense>
      </div>
      <h1>Cubert</h1>
      <p role="status">{done ? 'Ready' : 'Loading…'}</p>
    </div>
  </section>;
}
