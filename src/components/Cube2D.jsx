const layout = [['U', 1, 0], ['R', 2, 1], ['F', 1, 1], ['D', 1, 2], ['L', 0, 1], ['B', 3, 1]];
const colors = { U: '#f8fafc', R: '#ef4444', F: '#22c55e', D: '#facc15', L: '#f97316', B: '#3b82f6' };

export default function Cube2D({ facelets }) {
  return <svg viewBox="0 0 12 9" className="cube-net" role="img" aria-label="Cube state in two dimensions">
    {layout.flatMap(([face, x, y]) => Array.from({ length: 9 }, (_, i) => {
      const index = 'URFDLB'.indexOf(face) * 9 + i;
      return <rect key={index} x={x * 3 + i % 3 + .04} y={y * 3 + Math.floor(i / 3) + .04} width=".92" height=".92" rx=".12" fill={colors[facelets[index]] || '#334155'} stroke="#111827" strokeWidth=".07" />;
    }))}
  </svg>;
}
