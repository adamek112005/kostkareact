import { useEffect, useMemo, useState } from 'react';
import { crossPairLabel } from '../domain/phaseBreakdown.js';
import { colorFor } from '../domain/stageColors.js';
import { OLL_CASES, PLL_CASES } from '../domain/algorithms.js';
import { effectiveTime, formatSolveTime } from '../domain/statistics.js';
import { breakdown, addSample, stages, longestPause } from '../domain/solveComparison.js';
import CaseImage from './CaseImage.jsx';
import { CubertIcon } from './GeneralSettings.jsx';
import HomeIcon from './HomeIcon.jsx';

export { breakdown as getPhaseAnalysis };
const number = value => Number.isFinite(value) ? value.toFixed(2) : '—';
const time = ms => Number.isFinite(ms) ? number(ms / 1000) + 's' : '—';
const percentage = (part, total) => Math.round(100 * part / total) + '%';

function useComparison(solves, position) {
  const prior = useMemo(() => position >= 0 ? solves.slice(position + 1, position + 101) : [], [solves, position]);
  const [result, setResult] = useState(null);
  useEffect(() => {
    let timer, i = 0;
    const stats = { size: prior.length };
    function batch() {
      const end = Math.min(i + 5, prior.length);
      while (i < end) addSample(stats, prior[i++]);
      if (i < prior.length) timer = setTimeout(batch, 0);
      else setResult({ prior, stats });
    }
    timer = setTimeout(batch, 0);
    return () => clearTimeout(timer);
  }, [prior]);
  return result?.prior === prior ? result.stats : {};
}

function Delta({ value, verbose, signed }) {
  if (!Number.isFinite(value)) return null;
  const direction = Math.sign(Math.round(value / 10));
  return <strong className={direction < 0 ? 'sb-gain' : direction > 0 ? 'sb-loss' : ''}>
    {direction ? signed ? direction < 0 ? '−' : '+' : direction < 0 ? '↓ ' : '↑ ' : ''}
    {time(Math.abs(value))}{verbose && (direction < 0 ? ' faster' : direction > 0 ? ' slower' : ' difference')}
  </strong>;
}

function Metrics({ moves, tps, fluency }) {
  return <div className="sb-metrics">{[['Moves', moves ?? '—'], ['TPS', number(Number(tps ?? NaN))], ['Fluency', fluency ?? '—']].map(([label, value]) =>
    <div key={label}><strong>{value}</strong>{label}</div>)}</div>;
}

function diagram(step) {
  if (!step.done || step.skipped || step.caseId == null) return null;
  const cases = step.kind === 'oll' ? OLL_CASES : step.kind === 'pll' ? PLL_CASES : [];
  const item = cases.find(entry => String(entry.id) === String(step.caseId));
  return item ? { item, set: step.kind.toUpperCase() } : null;
}

function Hint({ main, stats }) {
  const slow = main.filter(s => s.done && !s.skipped && Number.isFinite(s.rec) && stats[s.kind]?.count >= 5)
    .map(s => ({ step: s, diff: s.time - stats[s.kind].mean, rec: s.rec - stats[s.kind].rec }))
    .sort((a,b) => b.diff - a.diff)[0];
  if (!slow || slow.diff < 100) return null;
  const { step, diff, rec } = slow;
  return <aside className="sb-hint"><CubertIcon /><div><strong>{step.label} took {time(diff)} longer than usual.</strong>
    {step.kind === 'cross' ? 'Review your cross solution.' : rec > diff / 2 ? 'Review your recognition.' : 'Review your execution.'}</div></aside>;
}

function Detail({ step, title, analysis, sample, onReplay, onCase, onBack }) {
  const info = diagram(step);
  const pause = longestPause(analysis, step);
  const hasSplit = Number.isFinite(step.rec) && Number.isFinite(step.exe) && step.time > 0;
  const ratio = hasSplit ? Math.max(0, Math.min(1, step.rec / step.time)) : 0;
  const rows = [
    ...(sample && !step.skipped ? [['Your average', time(sample.mean)], ['Your best', time(sample.best)], ['Difference', <Delta signed value={step.time - sample.mean} />]] : []),
    ['Time so far', time(step.cum)], ...(pause != null ? [['Longest pause', time(pause)]] : [])
  ];
  return <section className="sb-detail" aria-label="Selected stage">
    <div className="sb-line"><b>{info && <span className="sb-image"><CaseImage {...info} instant /></span>}{title}</b>
      <div>{step.skipped ? 'Skip' : time(step.time)}{analysis.complete && Number.isFinite(step.time) && analysis.total.time > 0 && <small>{percentage(step.time,analysis.total.time)} of solve</small>}</div></div>
    {!step.skipped && <>
      <div className="sb-split"><div>Recognition<strong>{step.kind === 'cross' ? '—' : time(step.rec)}</strong></div><div>Execution<strong>{time(step.exe)}</strong></div></div>
      {hasSplit && <div className="sb-ratio">{[ratio,1-ratio].map((r,i) => <span key={i} style={{width: percentage(r,1)}}>{r >= .16 && percentage(r,1)}</span>)}</div>}
      <Metrics moves={step.turns} tps={step.tps} fluency={step.kind !== 'cross' && hasSplit ? ((1-ratio)*100).toFixed(1)+'%' : null} />
    </>}
    <dl>{rows.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <div className="sb-links">{info && onCase && <button onClick={() => onCase(info)}>View case</button>}
      {onReplay && !step.skipped && step.moveEnd > step.moveStart && <button onClick={() => onReplay(step)}><HomeIcon name="Play" />Replay stage</button>}</div>
    <button className="sb-back" onClick={onBack}>Back to overview</button>
  </section>;
}

export function PhaseCards({ analysis, solve, stats = {}, onFocusStage, onReplay, onCase }) {
  const [selected, select] = useState(null);
  const steps = analysis?.steps?.length ? stages(analysis) : [];
  const current = steps[selected];
  const main = steps.filter(s => s.kind !== 'slot');
  const total = analysis?.total;
  const label = step => step.kind === 'slot' ? 'Pair ' + (steps.indexOf(step)-1) :
    step.kind === 'cross' ? crossPairLabel(steps) || step.label : diagram(step) ? step.kind.toUpperCase()+' '+step.caseId : step.label;
  const focus = index => { select(index); onFocusStage?.(index !== null); };
  const comparison = stats.total && solve && !solve.unverifiedTime && !solve.dnf && solve.time != null;
  const range = 'vs last ' + stats.size;
  return <>
    {!current && <>
      <div className="sb-hero">
        <div className="sb-result"><b>{analysis?.displayTime || (solve ? formatSolveTime(solve,'s') : time(total?.time))}</b>
          {comparison && <div><Delta value={effectiveTime(solve)*1000-stats.total.mean} verbose /><small>{range}</small></div>}</div>
        {total && <Metrics moves={solve?.count ?? total.turns} tps={solve?.tps ?? total.tps} fluency={analysis.fluency != null ? analysis.fluency+'%' : null} />}
      </div>
      {total?.time > 0 && main.length === 4 && main.every(s => s.done && Number.isFinite(s.time)) && <>
        <div className="sb-track">{main.map(s => <i key={s.kind} style={{background:colorFor(s), flex:s.time}} />)}</div>
        <div className="sb-key">{main.map(s => <span key={s.kind}><i style={{background:colorFor(s)}} />{s.kind === 'fullF2l' ? 'F2L' : s.label} {percentage(s.time,total.time)}</span>)}</div>
      </>}
      {total && <details className="sb-more"><summary>Timing details</summary>Recognition {time(total.rec)} · Execution {time(total.exe)} · {total.turns} turns · {number(total.tps)} TPS</details>}
    </>}
    {!steps.length ? (!solve?.manual && !!solve?.moves?.length && <p>Detailed stage statistics are not available for this solve.</p>) : <>
      {Math.abs(analysis.timeDifference) >= 10 && <p>Timed stages {time(total.time)} differ from the saved time.</p>}
      {analysis.plus2 && <p>Stage times exclude the +2 penalty.</p>}
      <div className="sb-heading"><strong>Stages</strong>{main.some(s => stats[s.kind]) && <span>{range}</span>}</div>
      <div className="sb-grid">{steps.map((s,i) => {
        const info = diagram(s);
        const sample = stats[s.kind];
        return <button key={i} className={s.kind === 'slot' ? 'sb-pair' : ''} style={{'--stage':colorFor(s,i)}} disabled={!s.done}
          aria-pressed={i === selected} onClick={() => focus(selected === i ? null : i)}>
          <span>{label(s)}</span><strong>{!s.done ? '—' : s.skipped ? 'Skip' : time(s.time)}</strong>
          {sample && s.done && !s.skipped && <Delta value={s.time-sample.mean} />}
          {info && <span className="sb-image"><CaseImage {...info} instant /></span>}
        </button>;
      })}</div>
      {current ? <Detail key={selected} step={current} title={[label(current), ['cross','slot'].includes(current.kind) && (current.chip || (current.caseId && current.caseId !== 'other' && 'F2L '+current.caseId))].filter(Boolean).join(' · ')}
        analysis={analysis} sample={stats[current.kind]} onBack={() => focus(null)} onReplay={onReplay} onCase={onCase} /> :
        !solve?.timingApproximate && analysis.complete && <Hint main={main} stats={stats} />}
    </>}
  </>;
}

export default function SolvePhaseCards({ solve, solves, position, ...props }) {
  const analysis = useMemo(() => breakdown(solve), [solve]);
  const stats = useComparison(solves, position);
  return <PhaseCards analysis={analysis} solve={solve} stats={stats} {...props} />;
}
