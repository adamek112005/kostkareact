import { useCallback, useId, useMemo, useState } from 'react';
import { getSolveStages } from '../domain/solveStages.js';
import Modal from './Modal.jsx';

const palette = { white: '#f8fafc', yellow: '#facc15', red: '#ef4444', orange: '#f97316', green: '#16c450', blue: '#2563eb' };
const facePalette = { U: palette.white, D: palette.yellow, R: palette.red, L: palette.orange, F: palette.green, B: palette.blue };
const opposite = { white: 'yellow', yellow: 'white', red: 'orange', orange: 'red', green: 'blue', blue: 'green' };
const labels = ['Cross', 'F2L', 'OLL', 'PLL'];
const seconds = value => `${(value / 1000).toFixed(2)}s`;

function Pie({ values, names, fills, gradients, id, onSelect, large = false }) {
  const total = values.reduce((sum, value) => sum + value, 0);
  let start = -Math.PI / 2;
  return <svg className={`stage-chart-graphic${large ? ' stage-chart-graphic-large' : ''}`} viewBox="0 0 120 120" role="img" aria-label={names.map((name, index) => `${name} ${seconds(values[index])}, ${total ? (values[index] / total * 100).toFixed(1) : '0.0'}%`).join(', ')}>
    <defs>{gradients.map((colors, index) => <linearGradient key={index} id={`${id}-${index}`} x1="0%" y1="0%" x2="100%" y2="100%">{colors.map((color, n) => <stop key={n} offset={`${n * 100 / (colors.length - 1)}%`} stopColor={color}/>)}</linearGradient>)}</defs>
    {values.map((value, index) => {
      const angle = total ? value / total * Math.PI * 2 : 0;
      const from = start; start += angle;
      if (!value) return null;
      const point = a => [60 + 56 * Math.cos(a), 60 + 56 * Math.sin(a)];
      const [x1, y1] = point(from), [x2, y2] = point(start);
      const d = angle >= Math.PI * 2 - 1e-8 ? 'M 60 4 A 56 56 0 1 1 59.999 4 Z' : `M 60 60 L ${x1} ${y1} A 56 56 0 ${angle > Math.PI ? 1 : 0} 1 ${x2} ${y2} Z`;
      const middle = from + angle / 2, radius = angle < .6 ? 42 : 34;
      return <g key={names[index]} onClick={onSelect ? () => onSelect(index) : undefined} onKeyDown={onSelect ? event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(index); } } : undefined} role={onSelect ? 'button' : undefined} tabIndex={onSelect ? 0 : undefined} aria-label={onSelect ? `Show ${names[index]} statistics` : undefined} className={onSelect ? 'stage-slice-button' : undefined}>
        <path d={d} fill={fills[index].startsWith('gradient:') ? `url(#${id}-${fills[index].slice(9)})` : fills[index]} stroke="var(--page-bg)" strokeWidth=".5"><title>{names[index]}: {seconds(value)}</title></path>
        <text x={60 + radius * Math.cos(middle)} y={60 + radius * Math.sin(middle)} textAnchor="middle" dominantBaseline="central" className="stage-slice-label" fontSize={angle < .3 ? 4 : angle < .6 ? 5 : 6}>{seconds(value)}</text>
      </g>;
    })}
  </svg>;
}

function StepPanel({ title, duration, total, step }) {
  if (!step) return <div className="stage-detail-panel"><h3>{title}</h3><p>Detailed statistics are not available.</p></div>;
  const turns = Number.isFinite(step.turns) ? step.turns : 0;
  const rows = [['Time', seconds(duration)], ['Share', `${total ? (duration / total * 100).toFixed(1) : '0.0'}%`], ['Recognition', Number.isFinite(step.rec) ? seconds(step.rec) : '—'], ['Execution', Number.isFinite(step.exe) ? seconds(step.exe) : '—'], ['Sum', Number.isFinite(step.cum) ? seconds(step.cum) : '—'], ['Turns', turns], ['TPS', duration ? (turns / (duration / 1000)).toFixed(1) : '—']];
  return <div className="stage-detail-panel"><h3>{title}</h3>{step.chip && <p>{step.chip}</p>}<dl>{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl></div>;
}

export default function SolveStageChart({ solve }) {
  const chart = useMemo(() => getSolveStages(solve), [solve]);
  const id = `stage-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [open, setOpen] = useState(false), [view, setView] = useState('stages'), [selected, setSelected] = useState(null);
  const close = useCallback(() => { setOpen(false); setView('stages'); setSelected(null); }, []);
  if (!chart) return <section className="stage-chart" aria-label="Solve stages"><h2>Latest solve stages</h2><p>No complete timed CFOP breakdown is available for the latest solve.</p></section>;
  const { crossColor, stages, pairs, stageDetails, pairDetails } = chart;
  const total = stages.reduce((sum, value) => sum + value, 0);
  const last = palette[opposite[crossColor]] || palette.yellow;
  const sides = Object.keys(palette).filter(color => color !== crossColor && color !== opposite[crossColor]).map(color => palette[color]);
  const stageFills = [palette[crossColor] || palette.white, 'gradient:0', `color-mix(in srgb, ${last} 80%, white)`, `color-mix(in srgb, ${last} 78%, black)`];
  const pairNames = ['F2L 1', 'F2L 2', 'F2L 3', 'F2L 4'];
  const pairGradients = pairNames.map((_, index) => (pairDetails?.[index]?.colors || []).map(color => facePalette[color]).filter(Boolean));
  const pairFills = pairNames.map((_, index) => pairGradients[index].length >= 2 ? `gradient:${index}` : sides[index]);
  const gradients = pairGradients.map((colors, index) => colors.length >= 2 ? colors : [sides[index], sides[(index + 1) % 4]]);
  const selectStage = index => { if (index === 1) { setView('pairs'); setSelected(null); } else setSelected(index); };
  const stageStep = selected === null ? null : stageDetails.find(step => step.kind === ['cross', 'slot', 'oll', 'pll'][selected]);
  return <section className="stage-chart" aria-label="Latest solve stages"><h2>Latest solve stages</h2><div className="stage-chart-content"><button className="stage-chart-button" onClick={() => setOpen(true)} aria-label="Open solve stage details"><Pie values={stages} names={labels} fills={stageFills} gradients={[sides]} id={`${id}-small`} /></button></div><p className="stage-chart-note">Select the chart for details.</p>
    {open && <Modal title="Solve stage details" onClose={close}><div className="stage-chart-content">
      {view === 'stages' ? <Pie values={stages} names={labels} fills={stageFills} gradients={[sides]} id={`${id}-stages`} large onSelect={selectStage} /> : pairs && stages[1] > 0 ? <Pie values={pairs} names={pairNames} fills={pairFills} gradients={gradients} id={`${id}-pairs`} large onSelect={setSelected} /> : <p>Individual F2L pair times are not available for this solve.</p>}
      {view === 'stages' ? selected === null ? <div className="stage-detail-panel"><h3>Choose a stage</h3><p>Select a slice to see its statistics.</p></div> : <StepPanel title={labels[selected]} duration={stages[selected]} total={total} step={stageStep} /> : selected === null ? <div className="stage-detail-panel"><h3>Choose an F2L pair</h3><p>Select a slice to see its statistics.</p></div> : <StepPanel title={pairNames[selected]} duration={pairs?.[selected] ?? 0} total={stages[1]} step={pairDetails?.[selected]} />}
    </div><p>Total timed moves: <strong>{seconds(total)}</strong></p>
    {view === 'pairs' && <button onClick={() => { setView('stages'); setSelected(null); }}>← All stages</button>}
    <div className="stage-select-buttons">{(view === 'stages' ? labels : pairNames).map((name, index) => <button key={name} onClick={() => view === 'stages' ? selectStage(index) : setSelected(index)}>{name}</button>)}</div><p className="stage-chart-note">Penalties are not included.</p>
    </Modal>}
  </section>;
}
