import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cubePlayback } from '../domain/cubePlayback.js';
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
  const [speaking, setSpeaking] = useState(false);
  const player = useRef(null);
  const settings = useRef(null);
  const model = useRef(null);
  const art = useRef(null);
  const layers = useMemo(() => {
    const pieces = [];
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      pieces.push({ xyz:[x,y,z], stickers:[], offset:'translate3d(' + x*40 + 'px,' + -y*40 + 'px,' + z*40 + 'px)' });
    }
    for (let i = 0; i < 54; i++) {
      const face = faces[Math.floor(i/9)];
      const [x,y,z] = position(face, i%9);
      const piece = pieces[(x+1)*9 + (y+1)*3 + z+1];
      piece.stickers.push(<span key={i} data-sticker={i} className="cube3d-sticker"
        style={{ transform:piece.offset + ' ' + orientations[face] + ' translateZ(20px)' }} />);
    }
    return pieces.map(({xyz,offset,stickers},i) => <div key={i} className="cube3d-layer" data-position={xyz.join(',')}>
      <div className="cube3d-cubie" style={{transform:offset}}>
        {[...faces].map(face => <span key={face} style={{transform:orientations[face] + ' translateZ(19px)'}} />)}
      </div>
      {stickers}
    </div>);
  }, []);

  useLayoutEffect(() => { settings.current = { replayDuration, onTurnComplete }; });
  useLayoutEffect(() => {
    const pieces = [...model.current.querySelectorAll('[data-position]')].map(node => ({
      node, xyz:node.dataset.position.split(',').map(Number),
    }));
    const stickers = [...model.current.querySelectorAll('[data-sticker]')].sort((a,b) => a.dataset.sticker - b.dataset.sticker);
    let shown, green, lastPlan, moving = [];
    function paint(snapshot, plan, progress) {
      // Reset transforms and recolor in the same frame, without moving DOM nodes.
      if (shown !== snapshot) {
        for (let i = 0; i < 54; i++) {
          if (!shown || shown[i] !== snapshot[i]) stickers[i].style.backgroundColor = colors[snapshot[i]] || '#334155';
        }
        green = [...faces].find((_, i) => snapshot[i*9+4] === 'F');
        shown = snapshot;
      }
      if (lastPlan !== plan) {
        for (const {node} of moving) node.style.transform = '';
        moving = plan ? pieces.filter(({xyz}) => plan.angles[xyz[plan.index]+1]) : [];
        lastPlan = plan;
      }
      const rotations = plan?.angles.map(angle => angle ? 'rotate' + plan.axis + '(' + angle*progress + 'deg)' : '');
      for (const {node,xyz} of moving) node.style.transform = rotations[xyz[plan.index]+1];
      if (art.current) {
        art.current.hidden = !green;
        if (!green) return;
        const center = plan && position(green,4)[plan.index];
        const travels = plan && (center === 0 || plan.angles.every(angle => angle === plan.angles[0]));
        art.current.style.transform = (travels ? rotations[center+1] : '') + ' ' + orientations[green];
      }
    }
    const playback = cubePlayback({ replay, settings:() => settings.current, paint, speaking:setSpeaking });
    player.current = playback;
    const unsubscribe = subscribeMoves(playback.enqueue);
    return () => {
      unsubscribe();
      playback.dispose();
      for (const {node} of moving) node.style.transform = '';
    };
  }, [subscribeMoves, replay]);
  useLayoutEffect(() => { player.current.sync(facelets); }, [facelets, subscribeMoves, replay]);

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
  return <div className={`cube3d-stage texture-${texture}${interactive ? ' is-interactive' : ''}`} role="img" aria-label={interactive ? 'Cube state in three dimensions; drag to rotate' : mood === 'yawning' ? 'Yawning Cubert' : 'Three-dimensional cube'}>
    <div ref={model} className="cube3d" onPointerDown={interactive ? drag : undefined} style={{ transform: `rotateX(${rotation.x}deg) rotateY(${rotation.y}deg)` }}>
      {layers}
      <div ref={art} className="cube3d-layer">
        {texture === 'cubert' && <CubertFace orientation="" mood={mood} speaking={speaking} />}
      </div>
    </div>
  </div>;
}
