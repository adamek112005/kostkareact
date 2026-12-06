import { useCallback, useId, useMemo, useState } from 'react';
import { getSolveStages } from '../domain/solveStages.js';
import Modal from './Modal.jsx';

const palette = { white: '#f8fafc', yellow: '#facc15', red: '#ef4444', orange: '#f97316', green: '#22c55e', blue: '#3b82f6' };
const opposite = { white: 'yellow', yellow: 'white', red: 'orange', orange: 'red', green: 'blue', blue: 'green' };
const labels = ['Cross', 'F2L', 'OLL', 'PLL'];
const seconds = value => `${(value / 1000).toFixed(2)}s`;

function Pie({ chart, id, onF2l, large = false }) {
  const { crossColor, stages } = chart;
  const total = stages.reduce((sum, value) => sum + value, 0);
  const last = palette[opposite[crossColor]] || palette.yellow;
  const sides = Object.keys(palette).filter(color => color !== crossColor && color !== opposite[crossColor]);
  const fills = [palette[crossColor] || palette.white, `url(#${id})`, `color-mix(in srgb, ${last} 55%, white)`, `color-mix(in srgb, ${last} 65%, black)`];
  let start = -Math.PI / 2;
  return <svg className={`stage-chart-graphic${large ? ' stage-chart-graphic-large' : ''}`} viewBox="0 0 120 120" role="img" aria-label={labels.map((label, index) => `${label} ${seconds(stages[index])}, ${(stages[index] / total * 100).toFixed(1)}%`).join(', ')}>
    <defs><linearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%">{sides.map((side, index) => <stop key={side} offset={`${index * 100 / 3}%`} stopColor={palette[side]} />)}</linearGradient></defs>
    {stages.map((value, index) => {
      const angle = value / total * Math.PI * 2;
      const from = start;
      start += angle;
      if (!value) return null;
      const point = a => [60 + 56 * Math.cos(a), 60 + 56 * Math.sin(a)];
      const [x1, y1] = point(from), [x2, y2] = point(start);
      const d = angle >= Math.PI * 2 - 1e-8 ? 'M 60 4 A 56 56 0 1 1 59.999 4 Z' : `M 60 60 L ${x1} ${y1} A 56 56 0 ${angle > Math.PI ? 1 : 0} 1 ${x2} ${y2} Z`;
      const middle = from + angle / 2;
      const radius = angle < .6 ? 42 : 34;
      const x = 60 + radius * Math.cos(middle), y = 60 + radius * Math.sin(middle);
      const clickable = index === 1 && onF2l;
      return <g key={labels[index]} onClick={clickable ? onF2l : undefined} onKeyDown={clickable ? event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onF2l(); } } : undefined} role={clickable ? 'button' : undefined} tabIndex={clickable ? 0 : undefined} aria-label={clickable ? 'Show F2L pairs' : undefined} className={clickable ? 'stage-slice-button' : undefined}>
        <path d={d} fill={fills[index]} stroke="var(--page-bg)" strokeWidth=".5"><title>{labels[index]}: {seconds(value)}</title></path>
        <text x={x} y={y} textAnchor="middle" dominantBaseline="central" className="stage-slice-label" fontSize={angle < .3 ? 4 : angle < .6 ? 5 : 6}>{seconds(value)}</text>
      </g>;
    })}
  </svg>;
}

export default function SolveStageChart({ solve }) {
  const chart = useMemo(() => getSolveStages(solve), [solve]);
  const id = `stage-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [open, setOpen] = useState(false);
  const [showPairs, setShowPairs] = useState(false);
  const close = useCallback(() => { setOpen(false); setShowPairs(false); }, []);
  if (!chart) return <section className="stage-chart" aria-label="Solve stages"><h2>Latest solve stages</h2><p>No complete timed CFOP breakdown is available for the latest solve.</p></section>;
  const { crossColor, stages, pairs } = chart;
  const total = stages.reduce((sum, value) => sum + value, 0);
  const last = palette[opposite[crossColor]] || palette.yellow;
  const sides = Object.keys(palette).filter(color => color !== crossColor && color !== opposite[crossColor]);
  const fills = [palette[crossColor] || palette.white, null, `color-mix(in srgb, ${last} 55%, white)`, `color-mix(in srgb, ${last} 65%, black)`];
  const legend = <ul className="stage-chart-legend">{labels.map((label, index) => <li key={label}><span className={`stage-swatch stage-swatch-${index}`} style={{ '--swatch': fills[index], '--side-0': palette[sides[0]], '--side-1': palette[sides[1]], '--side-2': palette[sides[2]], '--side-3': palette[sides[3]] }} />{label}<strong>{seconds(stages[index])} · {(stages[index] / total * 100).toFixed(1)}%</strong></li>)}</ul>;
  return <section className="stage-chart" aria-label="Latest solve stages"><h2>Latest solve stages</h2><div className="stage-chart-content">
    <button className="stage-chart-button" onClick={() => setOpen(true)} aria-label="Open solve stage details"><Pie chart={chart} id={`${id}-small`} /></button>{legend}
  </div><p className="stage-chart-note">Timed moves; final AUF is included in PLL. Select the chart for details.</p>
    {open && <Modal title="Solve stage details" onClose={close}><div className="stage-chart-content"><Pie chart={chart} id={`${id}-large`} large onF2l={() => setShowPairs(true)} />{legend}</div><p>Total timed moves: <strong>{seconds(total)}</strong></p><button onClick={() => setShowPairs(value => !value)}>{showPairs ? 'Hide F2L pairs' : 'Show F2L pairs'}</button>
      {showPairs && <div className="stage-pairs"><h3>F2L pairs</h3>{pairs ? <ul>{pairs.map((value, index) => <li key={index}><span>F2L {index + 1}</span><strong>{seconds(value)} · {stages[1] ? (value / stages[1] * 100).toFixed(1) : '0.0'}% of F2L</strong></li>)}</ul> : <p>Individual F2L pair times are not available for this solve.</p>}</div>}
      <p className="stage-chart-note">Final AUF is included in PLL. Penalties are not included.</p>
    </Modal>}
  </section>;
}
