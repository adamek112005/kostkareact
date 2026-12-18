import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animationQuarterTurns } from '../domain/cubeAnimation.js';
import CubertFace from './CubertFace.jsx';

const colors = { U: '#f8fafc', R: '#ef4444', F: '#22c55e', D: '#facc15', L: '#f97316', B: '#3b82f6' };
const faces = 'URFDLB';
const orientations = { U: 'rotateX(90deg)', R: 'rotateY(90deg)', F: '', D: 'rotateX(-90deg)', L: 'rotateY(-90deg)', B: 'rotateY(180deg)' };
const turns = { U: ['Y', 1, -1], D: ['Y', -1, 1], R: ['X', 1, 1], L: ['X', -1, -1], F: ['Z', 1, 1], B: ['Z', -1, -1], M: ['X', 0, -1], E: ['Y', 0, 1], S: ['Z', 0, 1], u: ['Y', 1, -1, true], d: ['Y', -1, 1, true], r: ['X', 1, 1, true], l: ['X', -1, -1, true], f: ['Z', 1, 1, true], b: ['Z', -1, -1, true], x: ['X', 0, 1, false, true], y: ['Y', 0, -1, false, true], z: ['Z', 0, 1, false, true] };

function isMoving(turn, x, y, z) {
  if (!turn) return false;
  if (turn.whole) return true;
  const coordinate = ({ X: x, Y: y, Z: z })[turn.axis];
  return turn.layers ? turn.layers.includes(coordinate) : turn.wide ? coordinate * turn.layer >= 0 : coordinate === turn.layer;
}

function position(face, index) {
  const row = Math.floor(index / 3), col = index % 3;
  if (face === 'U') return [col - 1, 1, row - 1];
  if (face === 'R') return [1, 1 - row, 1 - col];
  if (face === 'F') return [col - 1, 1 - row, 1];
  if (face === 'D') return [col - 1, -1, 1 - row];
  if (face === 'L') return [-1, 1 - row, col - 1];
  return [1 - col, 1 - row, -1];
}

export default function Cube3D({ facelets, subscribeMoves, texture = 'cubert', mood = 'happy', interactive = true, replay = false, replayDuration = 220, onTurnComplete, initialRotation, onViewRotationChange }) {
  const [rotation, setRotation] = useState(() => initialRotation || { x: -25, y: -35 });
  const [display, setDisplay] = useState({ facelets, turn: null, angle: 0 });
  const latest = useRef(facelets);
  const animation = useRef({ queue: [], busy: false, frame: null, active: false, sequence: 0 });
  const movingLayer = useRef(null);
  const replaySettings = useRef({ replay, replayDuration, onTurnComplete });
  replaySettings.current = { replay, replayDuration, onTurnComplete };
  latest.current = facelets;

  useEffect(() => {
    const state = animation.current;
    state.active = true;
    function playNext() {
      if (!state.active) return;
      // When input is faster than the display, snap past older visual frames only.
      // Each queued event carries its own full cube state; the timer never skips moves.
      if (!replaySettings.current.replay && state.queue.length > 4) state.queue.splice(0, state.queue.length - 4);
      const event = state.queue.shift();
      if (!event) { state.busy = false; setDisplay({ facelets: latest.current, turn: null, angle: 0 }); return; }
      state.busy = true;
      const physicalMove = event.physicalMoves?.[0] || event.move;
      const [axis, layer, direction, wide, whole] = turns[physicalMove[0]];
      const groupedRepeated = event.physicalMoves?.length > 1 && event.physicalMoves.every(move => move === physicalMove);
      const amount = animationQuarterTurns(physicalMove, event.physicalMoves);
      const duration = replaySettings.current.replay
        ? (Number.isFinite(event.durationMs) && event.durationMs > 0 ? event.durationMs : replaySettings.current.replayDuration)
        : Math.max(16, 55 - state.queue.length * 10);
      const layers = event.physicalMoves?.length === 2 && !groupedRepeated ? event.physicalMoves.map(move => turns[move[0]][1]) : null;
      const angle = replaySettings.current.replay && Number.isFinite(event.rotationDegrees)
        ? event.rotationDegrees : direction * amount * 90;
      const turn = { axis, layer, layers, wide, whole, duration, angle, after: event.after, id: ++state.sequence };
      setDisplay({ facelets: event.before, turn });
    }
    state.playNext = playNext;
    const unsubscribe = subscribeMoves(event => {
      if (!turns[event.move[0]]) return;
      state.queue.push(event);
      if (!state.busy) playNext();
    });
    return () => { state.active = false; unsubscribe(); state.current?.cancel(); cancelAnimationFrame(state.frame); state.queue = []; state.busy = false; };
  }, [subscribeMoves]);

  useLayoutEffect(() => {
    const turn = display.turn;
    const state = animation.current;
    if (!turn || !movingLayer.current || !state.active) return;
    if (typeof movingLayer.current.animate !== 'function') {
      setDisplay({ facelets: turn.after, turn: null, angle: 0 });
      if (replaySettings.current.replay) replaySettings.current.onTurnComplete?.();
      state.frame = requestAnimationFrame(() => { if (state.active) state.playNext(); });
      return;
    }
    const tween = movingLayer.current.animate(
      [{ transform: `rotate${turn.axis}(0deg)` }, { transform: `rotate${turn.axis}(${turn.angle}deg)` }],
      { duration: turn.duration, easing: 'linear', fill: 'forwards' },
    );
    state.current = tween;
    tween.onfinish = () => {
      if (!state.active || state.current !== tween) return;
      state.current = null;
      setDisplay({ facelets: turn.after, turn: null });
      if (replaySettings.current.replay) replaySettings.current.onTurnComplete?.();
      state.frame = requestAnimationFrame(() => { if (state.active) state.playNext(); });
    };
    return () => { tween.onfinish = null; tween.cancel(); if (state.current === tween) state.current = null; };
  }, [display.turn]);

  useEffect(() => { if (!animation.current.busy) setDisplay({ facelets, turn: null, angle: 0 }); }, [facelets]);
  function drag(event) {
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY, rotation };
    function move(e) { const next = { x: start.rotation.x - (e.clientY - start.y) * .5, y: start.rotation.y + (e.clientX - start.x) * .5 }; setRotation(next); onViewRotationChange?.(next); }
    function end() { target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', end); target.removeEventListener('pointercancel', end); }
    target.addEventListener('pointermove', move); target.addEventListener('pointerup', end); target.addEventListener('pointercancel', end);
  }
  const groups = [[], []];
  // Solid cubies hide the empty interior while a layer is turning.
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    const turn = display.turn;
    const moving = isMoving(turn, x, y, z);
    groups[moving ? 1 : 0].push(<div key={`cubie-${x}-${y}-${z}`} className="cube3d-cubie" style={{ transform: `translate3d(${x * 40}px, ${-y * 40}px, ${z * 40}px)` }}>
      {[...faces].map(face => <span key={face} style={{ transform: `${orientations[face]} translateZ(19px)` }} />)}
    </div>);
  }
  for (const [faceIndex, face] of [...faces].entries()) for (let index = 0; index < 9; index++) {
    const [x, y, z] = position(face, index);
    const turn = display.turn;
    const moving = isMoving(turn, x, y, z);
    groups[moving ? 1 : 0].push(<span key={`${face}${index}`} className="cube3d-sticker" style={{ backgroundColor: colors[display.facelets[faceIndex * 9 + index]] || '#334155', transform: `translate3d(${x * 40}px, ${-y * 40}px, ${z * 40}px) ${orientations[face]} translateZ(20px)` }} />);
  }
  const turn = display.turn;
  const greenFace = [...faces].find((face, index) => display.facelets[index * 9 + 4] === 'F');
  const faceArt = texture === 'cubert' && greenFace && <CubertFace orientation={orientations[greenFace]} mood={mood} speaking={Boolean(turn)} />;
  return <div className={`cube3d-stage texture-${texture}${interactive ? ' is-interactive' : ''}`} role="img" aria-label={interactive ? 'Cube state in three dimensions; drag to rotate' : mood === 'yawning' ? 'Yawning Cubert' : 'Three-dimensional cube'}>
    <div className="cube3d" onPointerDown={interactive ? drag : undefined} style={{ transform: `rotateX(${rotation.x}deg) rotateY(${rotation.y}deg)` }}>
      <div className="cube3d-layer">{groups[0]}</div>
      <div key={turn?.id ?? 'idle'} ref={movingLayer} className="cube3d-layer">{groups[1]}{turn?.whole && faceArt}</div>
      {!turn?.whole && faceArt}
    </div>
  </div>;
}
