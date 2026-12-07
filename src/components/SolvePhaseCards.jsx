import { useMemo, useState } from 'react';
import { analyzeSteps } from '../domain/cubeEngine.js';
import { combineLastLayerSteps } from '../domain/stepStats.js';

const colors = { white: '#f8fafc', yellow: '#facc15', red: '#ef4444', orange: '#f97316', green: '#22c55e', blue: '#3b82f6' };
const faceColors = { U: colors.white, D: colors.yellow, R: colors.red, L: colors.orange, F: colors.green, B: colors.blue };
const number = (value, suffix = '') => Number.isFinite(value) ? `${value.toFixed(2)}${suffix}` : '—';
const time = value => number(value / 1000, 's');

export function getPhaseAnalysis(solve) {
  if (!solve || solve.manual || !solve.scramble) return null;
  const raw = Array.isArray(solve.moves) ? solve.moves : String(solve.moves || '').trim().split(/\s+/).filter(Boolean);
  const moves = raw.map(item => {
    if (typeof item === 'string') {
      const match = item.match(/^([^@]+)@(\d+(?:\.\d+)?)$/);
      return match ? { m: match[1], t: Number(match[2]) } : null;
    }
    return item && typeof item.m === 'string' && Number.isFinite(item.t) ? item : null;
  });
  if (!moves.length || moves.some((move, index) => !move || move.t < 0 || (index > 0 && move.t < moves[index - 1].t)) || !moves.some(move => move.t > 0)) return null;
  try { return combineLastLayerSteps(analyzeSteps({ ...solve, moves })); } catch { return null; }
}

function colorFor(step, analysis, index) {
  if (step.kind === 'cross') return colors[analysis.crossColor] || '#f8fafc';
  if (step.kind === 'slot') return faceColors[step.colors?.[0]] || ['#ef4444', '#22c55e', '#3b82f6', '#f97316'][index - 1];
  return step.kind === 'oll' ? '#fde047' : '#ca8a04';
}

function StepMetrics({ step }) {
  const missing = !step.done || step.skipped;
  const data = [
    ['Time', missing ? '—' : time(step.time)],
    ['Recognition', missing || step.kind === 'cross' ? '—' : time(step.rec)],
    ['Execution', missing ? '—' : time(step.exe)],
    ['Sum', step.done ? time(step.cum) : '—'],
    ['Turns', missing || !Number.isFinite(step.turns) ? '—' : String(step.turns)],
    ['TPS', missing ? '—' : number(step.tps)],
  ];
  return <dl className="phase-metrics">{data.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}

export function PhaseCards({ analysis }) {
  const [selected, setSelected] = useState(0);
  if (!analysis?.steps?.length) return <p className="phase-unavailable">Detailed stage statistics are not available for this solve.</p>;
  const steps = analysis.steps.filter(step => step.kind !== 'auf');
  const current = steps[selected] || steps[0];
  const total = analysis.total || {};
  const totalStats = [['Time', time(total.time)], ['Recognition', time(total.rec)], ['Execution', time(total.exe)], ['Sum', time(total.time)], ['Turns', Number.isFinite(total.turns) ? String(total.turns) : '—'], ['TPS', number(total.tps)]];
  return <section className="phase-overview" aria-label="Solve stage statistics">
    <div className="phase-heading"><div><span className="phase-eyebrow">SOLVE BREAKDOWN</span><h3>Explore your solve</h3></div><span className="phase-total-time">{time(total.time)}</span></div>
    <div className="phase-total-stats" aria-label="Total statistics">{totalStats.map(([name, value]) => <div key={name}><span>{name}</span><strong>{value}</strong></div>)}</div>
    <div className="phase-grid" aria-label="Choose a stage">{steps.map((step, index) => {
      const color = colorFor(step, analysis, index);
      const name = step.kind === 'slot' ? `Pair ${index}` : step.label;
      const unavailable = !step.done;
      return <button key={`${step.kind}-${index}`} className={`phase-tile phase-tile-${index}${index === selected ? ' is-selected' : ''}`} style={{ '--phase-color': color }} onClick={() => setSelected(index)} aria-pressed={index === selected}>
        <span className="phase-tile-label">{name}</span><strong>{unavailable ? '—' : step.skipped ? 'Skip' : time(step.time)}</strong><small>{step.chip || (step.kind === 'slot' && step.caseId && step.caseId !== 'other' ? `F2L ${step.caseId}` : '\u00a0')}</small>
      </button>;
    })}</div>
    <div className="phase-detail" style={{ '--phase-color': colorFor(current, analysis, selected) }}>
      <div className="phase-detail-header"><div><span className="phase-eyebrow">SELECTED STAGE</span><h4>{current.kind === 'slot' ? `Pair ${selected}` : current.label}</h4></div>{current.skipped && <span className="phase-skip">Skip</span>}</div>
      <StepMetrics step={current} />
    </div>
  </section>;
}

export default function SolvePhaseCards({ solve }) {
  const analysis = useMemo(() => getPhaseAnalysis(solve), [solve]);
  return <PhaseCards analysis={analysis} />;
}
