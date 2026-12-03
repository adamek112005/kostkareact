import { useId, useMemo } from 'react';
import { getSolveStages } from '../domain/solveStages.js';

const palette = { white: '#f8fafc', yellow: '#facc15', red: '#ef4444', orange: '#f97316', green: '#22c55e', blue: '#3b82f6' };
const opposite = { white: 'yellow', yellow: 'white', red: 'orange', orange: 'red', green: 'blue', blue: 'green' };
const labels = ['Cross', 'F2L', 'OLL', 'PLL'];

export default function SolveStageChart({ solve }) {
  const chart = useMemo(() => getSolveStages(solve), [solve]);
  const patternId = `stage-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  if (!chart) return <section className="stage-chart" aria-label="Solve stages"><h2>Latest solve stages</h2><p>No complete timed CFOP breakdown is available for the latest solve.</p></section>;
  const { crossColor, stages } = chart;
  const lastColor = palette[opposite[crossColor]] || palette.yellow;
  const sides = Object.keys(palette).filter(color => color !== crossColor && color !== opposite[crossColor]);
  const fills = [palette[crossColor] || palette.white, `url(#${patternId})`, `color-mix(in srgb, ${lastColor} 55%, white)`, `color-mix(in srgb, ${lastColor} 65%, black)`];
  const total = stages.reduce((sum, value) => sum + value, 0);
  const circumference = 2 * Math.PI * 42;
  let offset = 0;
  return <section className="stage-chart" aria-label="Latest solve stages"><h2>Latest solve stages</h2><div className="stage-chart-content">
    <svg className="stage-chart-graphic" viewBox="0 0 120 120" role="img" aria-label={labels.map((label, index) => `${label} ${(stages[index] / total * 100).toFixed(1)}%`).join(', ')}>
      <defs><pattern id={patternId} patternUnits="userSpaceOnUse" width="16" height="16" patternTransform="rotate(45)">{sides.map((side, index) => <rect key={side} x={index * 4} width="4" height="16" fill={palette[side]} />)}</pattern></defs>
      {stages.map((value, index) => {
        const length = value / total * circumference;
        const currentOffset = offset;
        offset += length;
        return <circle key={labels[index]} cx="60" cy="60" r="42" fill="none" stroke={fills[index]} strokeWidth="22" strokeDasharray={`${length} ${circumference}`} strokeDashoffset={-currentOffset} transform="rotate(-90 60 60)" />;
      })}
    </svg>
    <ul className="stage-chart-legend">{labels.map((label, index) => <li key={label}><span className={`stage-swatch stage-swatch-${index}`} style={{ '--swatch': fills[index], '--side-0': palette[sides[0]], '--side-1': palette[sides[1]], '--side-2': palette[sides[2]], '--side-3': palette[sides[3]] }} />{label}<strong>{(stages[index] / 1000).toFixed(2)}s · {(stages[index] / total * 100).toFixed(1)}%</strong></li>)}</ul>
  </div><p className="stage-chart-note">Timed moves; final AUF is included in PLL.</p></section>;
}
