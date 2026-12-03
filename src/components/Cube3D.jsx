import { useEffect, useRef, useState } from 'react';

const colors = { U: '#f8fafc', R: '#ef4444', F: '#22c55e', D: '#facc15', L: '#f97316', B: '#3b82f6' };
const faces = 'URFDLB';
const orientations = { U: 'rotateX(90deg)', R: 'rotateY(90deg)', F: '', D: 'rotateX(-90deg)', L: 'rotateY(-90deg)', B: 'rotateY(180deg)' };
const turns = { U: ['Y', 1, -1], D: ['Y', -1, 1], R: ['X', 1, 1], L: ['X', -1, -1], F: ['Z', 1, 1], B: ['Z', -1, -1], M: ['X', 0, -1], E: ['Y', 0, 1], S: ['Z', 0, 1] };

function position(face, index) {
  const row = Math.floor(index / 3), col = index % 3;
  if (face === 'U') return [col - 1, 1, row - 1];
  if (face === 'R') return [1, 1 - row, 1 - col];
  if (face === 'F') return [col - 1, 1 - row, 1];
  if (face === 'D') return [col - 1, -1, 1 - row];
  if (face === 'L') return [-1, 1 - row, col - 1];
  return [1 - col, 1 - row, -1];
}

export default function Cube3D({ facelets, subscribeMoves, texture = 'classic' }) {
  const [rotation, setRotation] = useState({ x: -25, y: -35 });
  const [display, setDisplay] = useState({ facelets, turn: null, angle: 0 });
  const latest = useRef(facelets);
  const animation = useRef({ queue: [], busy: false, timer: null, frame: null });
  latest.current = facelets;

  useEffect(() => {
    const state = animation.current;
    let active = true;
    function playNext() {
      if (!active) return;
      const event = state.queue.shift();
      if (!event) { state.busy = false; setDisplay({ facelets: latest.current, turn: null, angle: 0 }); return; }
      state.busy = true;
      const [axis, layer, direction] = turns[event.move[0]];
      const amount = event.move.endsWith('2') ? 2 : event.move.endsWith("'") ? -1 : 1;
      const duration = Math.max(40, 140 - state.queue.length * 12);
      const turn = { axis, layer, duration };
      setDisplay({ facelets: event.before, turn, angle: 0 });
      state.frame = requestAnimationFrame(() => { state.frame = requestAnimationFrame(() => {
        if (active) setDisplay({ facelets: event.before, turn, angle: direction * amount * 90 });
      }); });
      state.timer = setTimeout(() => { setDisplay({ facelets: event.after, turn: null, angle: 0 }); playNext(); }, duration + 35);
    }
    const unsubscribe = subscribeMoves(event => {
      if (!turns[event.move[0]]) return;
      state.queue.push(event);
      // Avoid a long backlog after bursts while retaining the final cube state.
      if (state.queue.length > 30) state.queue.splice(0, state.queue.length - 30);
      if (!state.busy) playNext();
    });
    return () => { active = false; unsubscribe(); clearTimeout(state.timer); cancelAnimationFrame(state.frame); state.queue = []; state.busy = false; };
  }, [subscribeMoves]);

  useEffect(() => { if (!animation.current.busy) setDisplay({ facelets, turn: null, angle: 0 }); }, [facelets]);
  function drag(event) {
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY, rotation };
    function move(e) { setRotation({ x: start.rotation.x - (e.clientY - start.y) * .5, y: start.rotation.y + (e.clientX - start.x) * .5 }); }
    function end() { target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', end); target.removeEventListener('pointercancel', end); }
    target.addEventListener('pointermove', move); target.addEventListener('pointerup', end); target.addEventListener('pointercancel', end);
  }
  const groups = [[], []];
  for (const [faceIndex, face] of [...faces].entries()) for (let index = 0; index < 9; index++) {
    const [x, y, z] = position(face, index);
    const turn = display.turn;
    const moving = turn && ({ X: x, Y: y, Z: z })[turn.axis] === turn.layer;
    groups[moving ? 1 : 0].push(<span key={`${face}${index}`} className="cube3d-sticker" style={{ backgroundColor: colors[display.facelets[faceIndex * 9 + index]] || '#334155', transform: `translate3d(${x * 40}px, ${-y * 40}px, ${z * 40}px) ${orientations[face]} translateZ(20px)` }} />);
  }
  const turn = display.turn;
  return <div className={`cube3d-stage texture-${texture}`} onPointerDown={drag} role="img" aria-label="Cube state in three dimensions; drag to rotate">
    <div className="cube3d" style={{ transform: `rotateX(${rotation.x}deg) rotateY(${rotation.y}deg)` }}>
      <div className="cube3d-layer">{groups[0]}</div>
      <div className="cube3d-layer" style={turn ? { transform: `rotate${turn.axis}(${display.angle}deg)`, transition: `transform ${turn.duration}ms linear` } : undefined}>{groups[1]}</div>
    </div>
  </div>;
}
