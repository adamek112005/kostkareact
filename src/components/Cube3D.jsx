import { useState } from 'react';

const colors = { U: '#f8fafc', R: '#ef4444', F: '#22c55e', D: '#facc15', L: '#f97316', B: '#3b82f6' };
const faces = ['U', 'R', 'F', 'D', 'L', 'B'];

export default function Cube3D({ facelets }) {
  const [rotation, setRotation] = useState({ x: -25, y: -35 });
  function drag(event) {
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY, rotation };
    function move(e) { setRotation({ x: start.rotation.x - (e.clientY - start.y) * .5, y: start.rotation.y + (e.clientX - start.x) * .5 }); }
    function end() { target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', end); target.removeEventListener('pointercancel', end); }
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
  }
  return <div className="cube3d-stage" onPointerDown={drag} role="img" aria-label="Stan kostki w trzech wymiarach; przeciągnij, aby obrócić">
    <div className="cube3d" style={{ transform: `rotateX(${rotation.x}deg) rotateY(${rotation.y}deg)` }}>
      {faces.map((face, faceIndex) => <div key={face} className={`cube3d-face face-${face}`}>{Array.from({ length: 9 }, (_, index) => <span key={index} style={{ backgroundColor: colors[facelets[faceIndex * 9 + index]] || '#334155' }} />)}</div>)}
    </div>
  </div>;
}
