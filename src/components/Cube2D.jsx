import { CUBE_FACE_COLORS } from '../domain/cubeColors.js';

const layout = [['U', 1, 0], ['R', 2, 1], ['F', 1, 1], ['D', 1, 2], ['L', 0, 1], ['B', 3, 1]];

export default function Cube2D({ facelets }) {
  return <svg viewBox="0 0 12 9" className="cube-net" role="img" aria-label="Cube state in two dimensions">
    {layout.flatMap(([face, x, y]) => Array.from({ length: 9 }, (_, i) => {
      const index = 'URFDLB'.indexOf(face) * 9 + i;
      return <rect key={index} x={x * 3 + i % 3 + .04} y={y * 3 + Math.floor(i / 3) + .04} width=".92" height=".92" rx=".12" fill={CUBE_FACE_COLORS[facelets[index]] || '#334155'} stroke="#111827" strokeWidth=".07" />;
    }))}
  </svg>;
}
