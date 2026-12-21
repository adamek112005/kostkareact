import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { combineLiveTurns, planTurn, turnFrames } from '../domain/cubeAnimation.js';
import { CUBE_FACE_COLORS as colors } from '../domain/cubeColors.js';
import CubertFace from './CubertFace.jsx';

const faces = 'URFDLB';
const orientations = { U: 'rotateX(90deg)', R: 'rotateY(90deg)', F: '', D: 'rotateX(-90deg)', L: 'rotateY(-90deg)', B: 'rotateY(180deg)' };
function position(face, index) {
  const row = Math.floor(index / 3), col = index % 3;
  if (face === 'U') return [col - 1, 1, row - 1];
  if (face === 'R') return [1, 1 - row, 1 - col];
  if (face === 'F') return [col - 1, 1 - row, 1];
  if (face === 'D') return [col - 1, -1, 1 - row];
  if (face === 'L') return [-1, 1 - row, col - 1];
  return [1 - col, 1 - row, -1];
}

export default function Cube3D({ facelets, subscribeMoves, texture = 'cubert', mood = 'happy', interactive = true, replay = false, replayDuration = 220, onTurnComplete, initialRotation, onViewRotationChange, viewRef }) {
  const startView = useRef(initialRotation || { x: -25, y: -35 });
  const [rotation, setRotation] = useState(startView.current);
  const endDrag = useRef(null);
  useImperativeHandle(viewRef, () => ({
    resetView() {
      endDrag.current?.();
      setRotation(startView.current);
    },
  }), []);
  const [display, setDisplay] = useState({ facelets, turn: null });
  const animation = useRef({ queue: [], busy: false, frame: null, active: false, sequence: 0 });
  const movingLayer = useRef(new Map());
  const replaySettings = useRef({ replay, replayDuration, onTurnComplete });
  replaySettings.current = { replay, replayDuration, onTurnComplete };

  useEffect(() => {
    const state = animation.current;
    state.active = true;
    function playNext() {
      state.frame = null;
      if (!state.active) return;
      const settings = replaySettings.current;
      const event = state.queue.shift();
      if (!event) { state.busy = false; return; }
      state.busy = true;
      const plan = planTurn(event);
      const duration = settings.replay
        ? (Number.isFinite(event.durationMs) && event.durationMs > 0 ? event.durationMs : settings.replayDuration)
        : Math.max(18, 54 - state.queue.length * 12);
      const turn = { ...plan, duration, after: event.after, id: ++state.sequence };
      setDisplay({ facelets: event.before, turn });
    }
    state.complete = turn => {
      if (!state.active || state.sequence !== turn.id) return;
      if (replaySettings.current.replay) replaySettings.current.onTurnComplete?.();
      if (state.queue.length) playNext();
      else {
        state.busy = false;
        setDisplay({ facelets: turn.after, turn: null });
      }
    };
    const unsubscribe = subscribeMoves(event => {
      if (!state.active) return;
      const isReplay = replaySettings.current.replay;
      const pair = !isReplay && combineLiveTurns(state.queue.at(-1), event);
      if (pair) state.queue[state.queue.length - 1] = pair;
      else state.queue.push(event);
      state.target = event.after;
      // Only the visual backlog is bounded. Each live turn has its own before/after.
      if (!isReplay && state.queue.length > 4) state.queue.shift();
      if (state.busy || state.frame !== null) return;
      if (isReplay) playNext();
      else state.frame = requestAnimationFrame(playNext);
    });
    return () => {
      state.active = false;
      unsubscribe();
      cancelAnimationFrame(state.frame);
      state.frame = null;
      state.queue = [];
      state.busy = false;
      state.sequence++;
    };
  }, [subscribeMoves]);

  useLayoutEffect(() => {
    const state = animation.current;
    if (replaySettings.current.replay) return;
    if ((state.busy || state.frame !== null) && state.target === facelets) return;
    // A reset or authoritative snapshot supersedes queued visual states.
    state.sequence++;
    state.queue = [];
    state.busy = false;
    cancelAnimationFrame(state.frame);
    state.frame = null;
    setDisplay(current => !current.turn && current.facelets === facelets ? current : { facelets, turn: null });
  }, [facelets]);

  useLayoutEffect(() => {
    const turn = display.turn;
    const state = animation.current;
    if (!turn || !state.active || turn.id !== state.sequence) return;
    const tweens = [];
    try {
      for (const [angle, layer] of movingLayer.current) {
        if (angle && layer.animate) tweens.push(layer.animate(turnFrames(turn.axis, angle),
          { duration: turn.duration, easing: 'cubic-bezier(.24,.08,.42,1)', fill: 'forwards' }));
      }
    } catch {
      // An older WebView may expose only part of the Web Animations API.
      for (const tween of tweens) tween.cancel();
      tweens.length = 0;
    }
    if (!tweens.length) {
      const frame = requestAnimationFrame(() => state.complete(turn));
      return () => cancelAnimationFrame(frame);
    }
    // All layers start on the same document timeline. Commit one exact
    // snapshot and advance playback once, even when two layers counter-rotate.
    tweens[0].onfinish = () => state.complete(turn);
    return () => { tweens[0].onfinish = null; for (const tween of tweens) tween.cancel(); };
  }, [display.turn]);

  function drag(event) {
    endDrag.current?.();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY, rotation };
    function move(e) { const next = { x: start.rotation.x - (e.clientY - start.y) * .5, y: start.rotation.y + (e.clientX - start.x) * .5 }; setRotation(next); onViewRotationChange?.(next); }
    endDrag.current = end;
    function end() { endDrag.current = null; target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', end); target.removeEventListener('pointercancel', end); }
    target.addEventListener('pointermove', move); target.addEventListener('pointerup', end); target.addEventListener('pointercancel', end);
  }
  const layers = useMemo(() => {
    const turn = display.turn;
    const groups = new Map();
    function groupAt(position) {
      const angle = turn?.angles?.[position[turn.index] + 1] || 0;
      if (!groups.has(angle)) groups.set(angle, []);
      return groups.get(angle);
    }
    // Solid cubies hide the empty interior while a layer is turning.
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      groupAt([x, y, z]).push(<div key={`cubie-${x}-${y}-${z}`} className="cube3d-cubie" style={{ transform: `translate3d(${x * 40}px, ${-y * 40}px, ${z * 40}px)` }}>
        {[...faces].map(face => <span key={face} style={{ transform: `${orientations[face]} translateZ(19px)` }} />)}
      </div>);
    }
    for (const [faceIndex, face] of [...faces].entries()) for (let index = 0; index < 9; index++) {
      const [x, y, z] = position(face, index);
      groupAt([x, y, z]).push(<span key={`${face}${index}`} className="cube3d-sticker" style={{ backgroundColor: colors[display.facelets[faceIndex * 9 + index]] || '#334155', transform: `translate3d(${x * 40}px, ${-y * 40}px, ${z * 40}px) ${orientations[face]} translateZ(20px)` }} />);
    }
    const greenFace = [...faces].find((face, index) => display.facelets[index * 9 + 4] === 'F');
    const faceArt = texture === 'cubert' && greenFace && <CubertFace key="face" orientation={orientations[greenFace]} mood={mood} speaking={Boolean(turn)} />;
    // Keep the face in one piece. Follow the green centre only when it travels.
    if (faceArt) {
      const centre = position(greenFace, 4);
      if (turn?.angles && (centre[turn.index] === 0 || turn.angles.every(angle => angle === turn.angles[0]))) groupAt(centre).push(faceArt);
      else {
        if (!groups.has(0)) groups.set(0, []);
        groups.get(0).push(faceArt);
      }
    }
    return [...groups].map(([angle, children]) => <div key={angle} className="cube3d-layer"
        ref={node => { if (node) movingLayer.current.set(angle, node); else movingLayer.current.delete(angle); }}>
        {children}
      </div>);
  }, [display, texture, mood]);
  return <div className={`cube3d-stage texture-${texture}${interactive ? ' is-interactive' : ''}`} role="img" aria-label={interactive ? 'Cube state in three dimensions; drag to rotate' : mood === 'yawning' ? 'Yawning Cubert' : 'Three-dimensional cube'}>
    <div className="cube3d" onPointerDown={interactive ? drag : undefined} style={{ transform: `rotateX(${rotation.x}deg) rotateY(${rotation.y}deg)` }}>
      {layers}
    </div>
  </div>;
}
