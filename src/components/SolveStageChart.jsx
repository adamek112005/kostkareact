import { useCallback, useId, useMemo, useState } from 'react';
import { getSolveStages } from '../domain/solveStages.js';
import { STAGE_COLORS } from '../domain/stageColors.js';
import Modal from './Modal.jsx';

const palette = { white: '#fff8df', yellow: '#ffe247', red: '#ff4159', orange: '#ff9e35', green: '#58e54a', blue: '#35a8ff' };
const stageColors = [STAGE_COLORS.cross, STAGE_COLORS.oll, STAGE_COLORS.pll];
const facePalette = { U: palette.white, D: palette.yellow, R: palette.red, L: palette.orange, F: palette.green, B: palette.blue };
const opposite = { white: 'yellow', yellow: 'white', red: 'orange', orange: 'red', green: 'blue', blue: 'green' };
const labels = ['Cross', 'OLL', 'PLL'];
const seconds = value => `${(value / 1000).toFixed(2)}s`;

function Pie({ values, names, fills, patterns, id, onSelect, selectedIndex = null, large = false }) {
  const total = values.reduce((sum, value) => sum + value, 0);
  let start = -Math.PI / 2;
  const point = a => [60 + 56 * Math.cos(a), 60 + 56 * Math.sin(a)];
  const wedge = (from, to) => {
    if (to - from >= Math.PI * 2 - 1e-8) return 'M 60 4 A 56 56 0 1 1 59.999 4 Z';
    const [x1, y1] = point(from), [x2, y2] = point(to);
    return `M 60 60 L ${x1} ${y1} A 56 56 0 ${to - from > Math.PI ? 1 : 0} 1 ${x2} ${y2} Z`;
  };
  return <svg className={`stage-chart-graphic${large ? ' stage-chart-graphic-large' : ''}`} viewBox="0 0 120 120" role="img" aria-label={names.map((name, index) => `${name} ${seconds(values[index])}, ${total ? (values[index] / total * 100).toFixed(1) : '0.0'}%`).join(', ')}>
    {values.map((value, index) => {
      const angle = total ? value / total * Math.PI * 2 : 0;
      const from = start; start += angle;
      if (!value) return null;
      const d = wedge(from, start);
      const middle = from + angle / 2, radius = angle < .6 ? 42 : 34;
      const colors = fills[index].startsWith('pattern:') ? patterns[Number(fills[index].slice(8))] : null;
      return <g key={names[index]} onClick={onSelect ? () => onSelect(index) : undefined} onKeyDown={onSelect ? event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(index); } } : undefined} role={onSelect ? 'button' : undefined} tabIndex={onSelect ? 0 : undefined} aria-label={onSelect ? `Show ${names[index]} statistics` : undefined} className={onSelect ? `stage-slice-button${selectedIndex === index ? ' stage-slice-selected' : ''}` : undefined}>
        {colors ? <>
          {colors.map((color, n) => <path key={`color-${n}`} d={wedge(from + angle * n / colors.length, from + angle * (n + 1) / colors.length)} fill={color} />)}
          {colors.slice(1).map((color, n) => {
            const boundary = from + angle * (n + 1) / colors.length;
            const width = angle / colors.length * .06;
            const [x1, y1] = point(boundary - width), [x2, y2] = point(boundary + width);
            const blendId = `${id}-${index}-blend-${n}`;
            return <g key={blendId}><defs><linearGradient id={blendId} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}><stop offset="0%" stopColor={colors[n]}/><stop offset="100%" stopColor={color}/></linearGradient></defs><path d={wedge(boundary - width, boundary + width)} fill={`url(#${blendId})`} /></g>;
          })}
          {angle >= Math.PI * 2 - 1e-8 && (() => {
            const width = angle / colors.length * .06;
            const [x1, y1] = point(from - width), [x2, y2] = point(from + width);
            const blendId = `${id}-${index}-blend-wrap`;
            return <g><defs><linearGradient id={blendId} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}><stop offset="0%" stopColor={colors.at(-1)}/><stop offset="100%" stopColor={colors[0]}/></linearGradient></defs><path d={wedge(from - width, from + width)} fill={`url(#${blendId})`} /></g>;
          })()}
          <path className="stage-slice-border" d={d} fill="transparent" stroke="var(--page-bg)" strokeWidth=".5"><title>{names[index]}: {seconds(value)}</title></path>
        </> : <path className="stage-slice-border" d={d} fill={fills[index]} stroke="var(--page-bg)" strokeWidth=".5"><title>{names[index]}: {seconds(value)}</title></path>}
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

export default function SolveStageChart({ solve, showUnavailable = false, onOpen, chartData, disabled = false }) {
  const chart = useMemo(() => chartData ?? getSolveStages(solve), [solve, chartData]);
  const id = `stage-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [open, setOpen] = useState(false), [selected, setSelected] = useState(null);
  const close = useCallback(() => { setOpen(false); setSelected(null); }, []);
  if (!chart) return showUnavailable ? <p>Stage data is not available for this solve.</p> : null;
  const { crossColor, stages, stageDetails } = chart;
  const total = stages.reduce((sum, value) => sum + value, 0);
  const sides = ['red', 'blue', 'green', 'orange', 'white', 'yellow'].filter(color => color !== crossColor && color !== opposite[crossColor]).map(color => palette[color]);
  const stageFills = stageColors;
  const selectStage = index => setSelected(index);
  const stageStep = selected === null ? null : stageDetails.find(step => step.kind === ['cross', 'oll', 'pll'][selected]);
  return <section className="stage-chart" aria-label="Cross, OLL and PLL only; F2L excluded"><div className="stage-chart-content"><button className="stage-chart-button" disabled={disabled} onClick={onOpen || (() => setOpen(true))} aria-label="Open solve breakdown; chart excludes F2L" title="Cross, OLL and PLL only; F2L excluded"><Pie values={stages} names={labels} fills={stageFills} patterns={[sides]} id={`${id}-small`} /></button></div>
    {open && <Modal title="Solve stage details" onClose={close}><div className="stage-chart-content">
      <Pie values={stages} names={labels} fills={stageFills} patterns={[sides]} id={`${id}-stages`} large onSelect={selectStage} selectedIndex={selected} />
      {selected === null ? <div className="stage-detail-panel"><h3>Choose a stage</h3><p>Select a slice to see its statistics.</p></div> : <StepPanel title={labels[selected]} duration={stages[selected]} total={total} step={stageStep} />}
    </div><p>Cross, OLL and PLL only; F2L is excluded.</p>
    <div className="stage-select-buttons">{labels.map((name, index) => <button key={name} onClick={() => selectStage(index)}>{name}</button>)}</div>
    </Modal>}
  </section>;
}
