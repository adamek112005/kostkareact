import { useMemo, useState } from 'react';
import StatsSection from './StatsSection.jsx';
import { sessionStats } from '../domain/trainingStats.js';
import { STAGE_COLORS } from '../domain/stageColors.js';

import './trainingStats.css';

const seconds = n => Number.isFinite(n) ? n.toFixed(2) + 's' : '—';
const pct = (n, total) => total ? (100*n/total).toFixed(1) + '%' : '—';
const empty = <p className="stats-empty">No completed solves yet.</p>;

function Metrics({ entries }) {
  return <dl className="training-metrics">{entries.map(([key,value]) =>
    <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>;
}

function Sessions({ solves }) {
  const [period, setPeriod] = useState(0);
  const { periods, excluded } = useMemo(() => sessionStats(solves), [solves]);
  const s = periods[period];
  return <StatsSection title="Training activity" name="sessions" defaultOpen={false}>
    <div className="training-periods">{['Today','Last 7 days','Last 30 days'].map((name,i) =>
      <button key={name} type="button" aria-pressed={period === i} onClick={() => setPeriod(i)}>{name}</button>)}</div>
    {s.attempts ? <Metrics entries={[['Attempts',s.attempts],['Best',seconds(s.best)],['Mean',seconds(s.mean)],
      ['Median',seconds(s.median)],['+2',s.plus2],['DNF',s.dnf]]} /> : <p className="stats-empty">No solves in this period.</p>}
    {excluded > 0 && <p className="stats-caption">Excluded from date ranges: {excluded} missing or invalid dates.</p>}
  </StatsSection>;
}


function Improvement({ snapshot, prior, range }) {
  const [more,setMore] = useState(false);
  const fields = [['mean','Mean','s'],['tps','Turning',' TPS'],['moves','Moves',''],['fluency','Fluency','%'],
    ['median','Median','s'],['best','Best','s'],['deviation','Std. dev.','s'],['dnf','DNF',''],['plus2','+2','']];
  return <StatsSection name="improvement" title="Improvement">
    {!prior || !snapshot ? <p className="stats-empty">{range === 'all' ? 'Choose a smaller range to compare two periods.' : 'Comparison requires two groups of '+range+' attempts.'}</p> :
      <><button className="compare-list" aria-expanded={more} onClick={() => setMore(!more)}>
        {fields.slice(0,more ? fields.length : 3).map(([field,label,unit]) => {
          const [a,b] = [prior,snapshot].map(s => field === 'fluency' ? parseFloat(s.averageFluency) : Number(s.stats[field]));
          const delta = Number((b-a).toFixed(2));
          const gain = ['tps','fluency'].includes(field) ? delta : -delta;
          const digits = ['dnf','plus2'].includes(field) ? 0 : ['moves','fluency'].includes(field) ? 1 : 2;
          return <span key={field}><span>{label}</span><b>{Number.isFinite(b) ? b.toFixed(digits)+unit : '—'}</b>
            <strong data-change={Math.sign(gain)}>{Number.isFinite(delta) ? (delta > 0 ? '↑ ' : delta < 0 ? '↓ ' : '') + Math.abs(delta).toFixed(digits) + (unit === '%' ? ' pp' : unit.trim() === 'TPS' ? '' : unit) : '—'}</strong></span>;
        })}
      </button>{more && <small className="stats-caption">Compared with the previous {range} attempts.</small>}</>}
  </StatsSection>;
}

function Stages({ stages }) {
  const max = Math.max(0,...(stages || []).map(s => s.time));
  const total = (stages || []).reduce((sum, row) => sum + (row.time || 0), 0);
  return <StatsSection name="cfop" title="Stage performance">
    {!max ? <p className="stats-empty">Stage averages require timed cube moves.</p> : stages.map(row =>
      <details className="stage-insight" key={row.kind}>
        <summary className="overview-stage"><span>{row.kind === 'cross' ? 'Cross' : row.kind.toUpperCase()}</span>
          <span><i style={{width:100*row.time/max+'%',background:STAGE_COLORS[row.kind]}} /></span>
          <strong>{seconds(row.time)}</strong>
        </summary>
        <Metrics entries={[['Recognition',seconds(row.rec)],['Execution',seconds(row.exe)],
          row.kind === 'cross' ? ['Samples',row.count] : ['Fluency',pct(row.time - row.rec,row.time)]]} />
        {row.kind !== 'cross' && <small className="stats-caption">Based on {row.count} reliably timed {row.count === 1 ? 'solve' : 'solves'}.</small>}
      </details>)}
    {total > 0 && <div className="overview-stage stage-total" title="Sum of available stage averages">
      <span>Total</span>
      <span>{stages.filter(row => row.time > 0).map(row =>
        <i key={row.kind} style={{width:100*row.time/total+'%', background:STAGE_COLORS[row.kind]}} />)}</span>
      <strong>{seconds(total)}</strong>
    </div>}
  </StatsSection>;
}

export default function TrainingStats({ solves, rows, data, snapshot, prior, range }) {
  const { totals:t, slow, slowLimit } = data;
  return <>
    <Improvement snapshot={snapshot} prior={prior} range={range} />
    <Stages stages={snapshot?.stages} />
    <div className="training-stats">
      <StatsSection name="consistency" title="Consistency" defaultOpen={false}>
        {t.completed ? <><Metrics entries={[['Median',seconds(t.median)],['Std. dev.',seconds(t.deviation)],['Slow solves',pct(slow,t.completed)],
          ['Completed',t.completed],['Worst',seconds(snapshot ? Number(snapshot.stats.worst) : null)],['Mean',seconds(t.mean)]]} />
          <p className="stats-caption">{slow} of {t.completed} completed solves were over 20% slower than the median (above {seconds(slowLimit)}).</p></> : empty}
      </StatsSection>
      <StatsSection name="penalties" title="Penalties" defaultOpen={false}>
        <Metrics entries={[['+2',t.plus2+' · '+pct(t.plus2,t.attempts)],['DNF',t.dnf+' · '+pct(t.dnf,t.attempts)],['No penalty',rows.filter(s=>!s.plus2&&!s.dnf).length]]} />
      </StatsSection>
      <Sessions solves={solves} />
    </div>
    <StatsSection name="range-averages" title="Averages" defaultOpen={false}>
      <Metrics entries={['ao5','ao12','ao50','ao100'].map(key => [key,snapshot?.stats[key] ?? '—'])} />
    </StatsSection>
  </>;
}
