import { useMemo, useState } from 'react';
import { analyzeTimedSolve } from '../domain/solveAnalysis.js';
import { crossPairLabel, fullF2lSummary, preparePhaseBreakdown } from '../domain/phaseBreakdown.js';
import { STAGE_COLORS } from '../domain/stageColors.js';
import { OLL_CASES, PLL_CASES } from '../domain/algorithms.js';
import CaseImage from './CaseImage.jsx';

const colors = { white: '#f8fafc', yellow: '#facc15', red: '#ef4444', orange: '#f97316', green: '#22c55e', blue: '#3b82f6' };
const faceColors = { U: colors.white, D: colors.yellow, R: colors.red, L: colors.orange, F: colors.green, B: colors.blue };
const number = (value, suffix = '') => Number.isFinite(value) ? `${value.toFixed(2)}${suffix}` : '—';
const time = value => Number.isFinite(value) ? number(value / 1000, 's') : '—';

export function getPhaseAnalysis(solve) {
  const analyzed = analyzeTimedSolve(solve);
  return analyzed ? preparePhaseBreakdown(analyzed.rawResult, solve, analyzed.moves) : null;
}

function colorFor(step, index) {
  if (step.kind === 'cross') return STAGE_COLORS.cross;
  if (step.kind === 'fullF2l') return STAGE_COLORS.f2l;
  if (step.kind === 'slot') return faceColors[step.colors?.[0]] || ['#ef4444', '#22c55e', '#3b82f6', '#f97316'][index - 2];
  return step.kind === 'oll' ? STAGE_COLORS.oll : STAGE_COLORS.pll;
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
  const baseSteps = analysis.steps.filter(step => step.kind !== 'auf');
  const steps = [baseSteps[0], fullF2lSummary(baseSteps), ...baseSteps.slice(1)];
  const crossLabel = crossPairLabel(baseSteps);
  const current = steps[selected] || steps[0];
  const total = analysis.total || {};
  const displayTime = analysis.displayTime || time(total.time);
  const totalStats = [['Time', displayTime], ['Recognition', time(total.rec)], ['Execution', time(total.exe)], ['Turns', Number.isFinite(total.turns) ? String(total.turns) : '—'], ['TPS', number(total.tps)], ['Fluency', Number.isFinite(analysis.fluency) ? `${analysis.fluency}%` : '—']];
  return <section className="phase-overview" aria-label="Solve stage statistics">
    <div className="phase-heading"><div><span className="phase-eyebrow">SOLVE BREAKDOWN</span><h3>Explore your solve</h3></div><span className="phase-total-time">{displayTime}</span></div>
    <div className="phase-total-stats" aria-label="Total statistics">{totalStats.map(([name, value]) => <div key={name}><span>{name}</span><strong>{value}</strong></div>)}</div>
    {Number.isFinite(analysis.timeDifference) && Math.abs(analysis.timeDifference) >= 10 && <p className="phase-time-note">Timed stages: {time(total.time)}; the saved solve time differs from the recorded stage times.</p>}
    {analysis.plus2 && <p className="phase-time-note">The displayed solve time includes the +2 penalty; stage times do not.</p>}
    <p className="phase-time-note">F2L pair recognition is approximate without cube orientation tracking.</p>
    <div className="phase-grid" aria-label="Choose a stage">{steps.map((step, index) => {
      const color = colorFor(step, index);
      const name = step.kind === 'slot' ? `Pair ${index - 1}` : step.label;
      const unavailable = !step.done;
      const set = step.kind === 'oll' ? 'OLL' : step.kind === 'pll' ? 'PLL' : null;
      const cases = set === 'OLL' ? OLL_CASES : set === 'PLL' ? PLL_CASES : [];
      const item = !unavailable && !step.skipped && step.caseId != null ? cases.find(candidate => String(candidate.id) === String(step.caseId)) : null;
      return <button key={`${step.kind}-${index}`} className={`phase-tile phase-tile-${index}${item ? ' has-case-image' : ''}${index === selected ? ' is-selected' : ''}`} style={{ '--phase-color': color }} onClick={() => setSelected(index)} aria-pressed={index === selected}>
        <span className="phase-tile-label">{name}</span><strong>{unavailable ? '—' : step.skipped ? 'Skip' : time(step.time)}</strong><small>{step.kind === 'cross' && crossLabel ? [step.chip, crossLabel].filter(Boolean).join(' · ') : step.chip || (step.kind === 'slot' && step.caseId && step.caseId !== 'other' ? `F2L ${step.caseId}` : '\u00a0')}</small>{item && <span className="phase-case-image"><CaseImage key={`${set}-${item.id}`} set={set} item={item} /></span>}
      </button>;
    })}</div>
    <div className="phase-detail" style={{ '--phase-color': colorFor(current, selected) }}>
      <div className="phase-detail-header"><div><span className="phase-eyebrow">SELECTED STAGE</span><h4>{current.kind === 'slot' ? `Pair ${selected - 1}` : current.kind === 'cross' && crossLabel ? `${current.label} · ${crossLabel}` : current.label}</h4></div>{current.skipped && <span className="phase-skip">Skip</span>}</div>
      <StepMetrics step={current} />
    </div>
  </section>;
}

export default function SolvePhaseCards({ solve }) {
  const analysis = useMemo(() => getPhaseAnalysis(solve), [solve]);
  return <PhaseCards analysis={analysis} />;
}
