import { useCallback, useEffect, useRef, useState } from 'react';
import Cube3D from './Cube3D.jsx';
import { launchDuration, launchReplay, launchStart } from '../domain/launchReplay.js';
import { SOLVED_FACELETS } from '../domain/cubeEngine.js';

const launchAngle = { x: -25, y: -27 };
const MAX_PLAYBACK_MS = 4400;
const MAX_STARTUP_MS = 6500;
const READY_HOLD_MS = 280;

export default function LaunchScreen({ ready, onComplete, cubertMouthAnimations }) {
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
    if (!step || !listener.current) { complete(); return; }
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
    const startTimer = setTimeout(playTurn, 150);
    const fallbackTimer = setTimeout(complete, MAX_PLAYBACK_MS);
    return () => { clearTimeout(startTimer); clearTimeout(fallbackTimer); };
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
  const fraction = finished ? 1 : (currentTurn?.endMs ?? 0) / launchDuration;
  return <section className="launch-screen" data-cubert-mouth-animations={cubertMouthAnimations} aria-label="Cubert loading screen">
    <div className="launch-content">
      <h1>Cubert</h1>
      <Cube3D
        key={finished ? 'solved' : 'playing'}
        facelets={finished || reducedMotion ? SOLVED_FACELETS : launchStart}
        subscribeMoves={subscribeMoves}
        texture="cubert"
        mood={finished && !reducedMotion ? 'excited' : 'happy'}
        initialRotation={launchAngle}
        interactive={false}
        replay
        onTurnComplete={finishTurn}
      />
      <div className="launch-progress" aria-hidden="true">
        <div style={{ transform: `scaleX(${Math.min(1, fraction)})`, transitionDuration: `${currentTurn?.durationMs ?? 0}ms` }} />
      </div>
      <p role="status">{finished && ready ? 'Ready' : 'Loading…'}</p>
    </div>
  </section>;
}
