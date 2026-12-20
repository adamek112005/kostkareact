import { useState } from 'react';
import { effectiveTime, formatSolveTime } from '../domain/statistics.js';
import { recentDate } from '../domain/recentColumns.js';
import StatsSection from './StatsSection.jsx';

function Replay({ solve, onReplay }) {
  const canPlay = !solve.manual && solve.scramble?.trim() && (Array.isArray(solve.moves) ? solve.moves.length : String(solve.moves || '').trim());
  return canPlay ? <button className="record-play" aria-label={'Replay '+formatSolveTime(solve)} onClick={() => onReplay(solve.id)}>
    <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="12" cy="12" r="10"/><path d="M10 8l6 4-6 4z"/></svg>
  </button> : <small>{solve.manual ? 'Manual' : 'No replay'}</small>;
}

export default function StatsRecords({ solves, records, snapshot, onReplay }) {
  const [limit,setLimit] = useState(4);
  const [size,setSize] = useState(null);
  const best = records[0]?.solve;
  if (!best) return <p className="stats-empty">Complete a solve to set your first record.</p>;
  const stats = snapshot?.stats;
  const start = stats?.bestStarts?.[size];
  const personal = Object.entries(snapshot?.personal || {});
  return <>
    <section className="personal-best">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" aria-hidden="true"><path d="M6 3h12v5q0 8-6 8T6 8z M6 5H2q0 8 6 8 M18 5h4q0 8-6 8 M12 16v4 M7 22h10l-1-2H8z"/></svg>
      <div>Personal best<strong>{formatSolveTime(best)}s</strong>
        <small>{!best.manual && best.count ? best.count+' moves · '+(best.count/best.time).toFixed(2)+' TPS' : recentDate(best)?.toLocaleDateString()}</small>
      </div>
      <Replay solve={best} onReplay={onReplay} />
    </section>
    <StatsSection name="averages" title="Best averages">
      <div className="best-grid">{[5,12,50,100].map(n => {
        const value = stats?.['bestAo'+n];
        return <button key={n} aria-expanded={size===n} disabled={stats?.bestStarts?.[n] == null} onClick={() => setSize(size===n ? null : n)}>
          ao{n}<strong>{value == null ? '—' : Number.isFinite(Number(value)) ? value+'s' : value}</strong></button>;
      })}</div>
      {start != null && <div className="average-history">{solves.slice(start,start+size).map((s,i) =>
        <div className="record-line" key={s.id}>#{solves.length-start-i}<b>{formatSolveTime(s)}</b><Replay solve={s} onReplay={onReplay} /></div>)}</div>}
    </StatsSection>
    <StatsSection name="records" title="Record history">
      {records.slice(0,limit).map(({solve,number},i) => {
        const older = records[i+1]?.solve;
        return <div className="record-line" key={number}><i aria-hidden="true"/>
          <span><b>{formatSolveTime(solve)}s</b><small>#{number} {recentDate(solve)?.toLocaleDateString()}</small></span>
          <strong>{older && '−'+(effectiveTime(older)-effectiveTime(solve)).toFixed(2)+'s'}</strong>
          <Replay solve={solve} onReplay={onReplay}/></div>;
      })}
      {limit<records.length && <button onClick={() => setLimit(n => n+10)}>Show more records</button>}
    </StatsSection>
    <StatsSection name="other-records" title="Other records" defaultOpen={false}>
      {!personal.length && <p className="stats-empty">Reliable cube move times are required.</p>}
      {personal.map(([key,{id,value}]) => {
        const solve = solves.find(s => s.id === id);
        return <div key={key} className="record-line"><b>{key === 'cross' ? 'Cross' : key.toUpperCase()}</b>
          <span>{key === 'Moves' ? value : key === 'Fluency' ? value+'%' : value.toFixed(2)+(key === 'TPS' ? '' : 's')}</span>
          {solve && <Replay solve={solve} onReplay={onReplay}/>}</div>;
      })}
    </StatsSection>
  </>;
}
