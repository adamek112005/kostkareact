import { useCallback, useMemo, useState } from 'react';
import Modal from './Modal.jsx';
import { distributionStats } from '../domain/trainingStats.js';
import { effectiveTime } from '../domain/statistics.js';

const percent = n => Number(n.toFixed(1)) + '%';

function TimeBars({ rows }) {
  const [picked,setPicked] = useState(null);
  const { count, bins, thresholds, below } = useMemo(() => distributionStats(rows), [rows]);
  if (!bins) return <p className="stats-empty">{count ? 'Two different times are needed for a distribution.' : 'Complete a solve to see your progress.'}</p>;
  const max = Math.max(...bins);
  return <>
    <div className="time-bars">{bins.map((n,i) => {
      const label = i === 0 ? 'Under ' + thresholds[0] + 's' : i === 5 ? thresholds[4] + 's and up' : thresholds[i-1] + 's – <' + thresholds[i] + 's';
      return <button key={i} type="button" aria-pressed={picked===i} onClick={() => setPicked(picked===i ? null : i)}>
        <span>{percent(100*n/count)}</span><i style={{height: 80*n/max+'%'}} />
        <small><b>{label}</b><em>{n} {n === 1 ? 'solve' : 'solves'}</em></small></button>;
    })}</div>
    <dl className="sub-results">{below.map((n,i) => <div key={i}><dt>Sub-{thresholds[i]}</dt><dd>{percent(100*n/count)}</dd></div>)}</dl>
  </>;
}

function TurningLine({ rows }) {
  const path = useMemo(() => {
    const values = rows.filter(s => !s.unverifiedTime && !s.dnf && !s.manual && Number.isFinite(Number(s.tps)) && Number(s.tps)>0).map(s => Number(s.tps)).reverse();
    if (values.length < 2) return null;
    const stride = Math.ceil(values.length / 14);
    const points = [];
    for (let i=0;i<values.length;i+=stride) {
      const part = values.slice(i,i+stride);
      points.push(part.reduce((a,b) => a+b,0)/part.length);
    }
    const min = Math.min(...points), span = Math.max(...points) - min;
    const step = 154/(points.length-1);
    const ys = points.map(t => span >= .01 ? 35 - 30*(t-min)/span : 20);
    return ys.reduce((d,y,i) => i ? d + ' C' + (i-.5)*step + ' ' + ys[i-1] + ' ' + (i-.5)*step + ' ' + y + ' ' + i*step + ' ' + y : 'M0 ' + y,'');
  },[rows]);
  return path && <svg viewBox="-2 0 158 40" aria-label="Average TPS trend" role="img"><path d={path} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>;
}

function MetricHelp({ topic, stats, previous, count, onClose }) {
  const content = {
    comparison: ['Mean time comparison', <>
      <p>We compare your latest {count} attempts with the {count} attempts just before them. A lower time is faster.</p>
      <p className="metric-example">Previous mean <b>{previous?.toFixed(2)}s</b><br/>Current mean <b>{stats.mean}s</b></p>
      <p>The change is the current mean minus the previous mean. Both include +2 penalties and exclude DNFs.</p>
    </>],
    deviation: ['Standard deviation (σ)', <>
      <p>This shows how much your times vary around your mean. A smaller number means more consistent solves.</p>
      {stats.count > 0 && <p className="metric-example">Your mean is <b>{stats.mean}s</b>. The typical spread around it is <b>{stats.deviation}s</b>.</p>}
      <p>We square each time’s difference from the mean, average those squares, then take the square root. The chart uses this spread to set the bar boundaries.</p>
    </>],
    fluency: ['Fluency', <>
      <p>Fluency estimates how much of your solve you spent executing moves. Recognition is the time before the first move of each new stage.</p>
      <p className="metric-example">For a 10s solve with 3s of recognition, you get <b>(10 − 3) ÷ 10 × 100 = 70%</b>.</p>
      <p>We average the individual percentages for completed solves with full timing data. Pauses within a stage can still count as execution.</p>
    </>],
    turning: ['Turning (TPS)', <>
      <p>TPS means turns per second. It measures how quickly you turn the cube over the whole solve, including pauses.</p>
      <p className="metric-example">For 60 turns in 12 seconds, you get <b>60 ÷ 12 = 5 TPS</b>.</p>
      <p>We average the recorded TPS values for completed cube solves in this range. The line shows how your turning speed changed over time.</p>
    </>],
  };
  const [title, body] = content[topic];
  return <Modal title={title} className="metric-help" onClose={onClose}>{body}</Modal>;
}

function Gauges({ rows, stats, averageFluency, explain }) {
  const value = parseFloat(averageFluency);
  return <div className="overview-gauges">
    <section><h3><button type="button" className="metric-info" aria-haspopup="dialog" onClick={() => explain('fluency')}>Fluency</button></h3>
      <div className="fluency-dial">
        <svg viewBox="0 0 164 86" fill="none" strokeLinecap="round" strokeWidth="15" aria-hidden="true">
          <path stroke="var(--dial-track)" d="M9 77a73 68 0 0 1 146 0"/>
          {value > 0 && <path pathLength="100" strokeDasharray={value+' 100'} stroke="var(--gain)" d="M9 77a73 68 0 0 1 146 0"/>}
        </svg>
        <strong>{averageFluency}</strong>
      </div>
    </section>
    <section><h3><button type="button" className="metric-info" aria-haspopup="dialog" onClick={() => explain('turning')}>Turning</button></h3><strong>{stats.tps} <small>TPS</small></strong><TurningLine rows={rows} /></section>
  </div>;
}

const time = value => Number.isFinite(Number(value)) ? value + 's' : value;
export default function StatsOverview({ solves, rows, range, snapshot, onExpand, onRecords }) {
  const [topic, explain] = useState(null);
  const closeHelp = useCallback(() => explain(null), []);

  const previous = useMemo(() => {
    if (range === 'all' || rows.length < Number(range) || solves.length < rows.length*2 || !rows.length) return null;
    const valid = solves.slice(rows.length,2*rows.length).filter(s => !s.unverifiedTime && !s.dnf && Number(s.time)>0);
    return valid.length ? valid.reduce((sum,s) => sum + effectiveTime(s),0)/valid.length : null;
  }, [solves,rows,range]);
  const stats = snapshot?.stats;
  const delta = previous != null && stats && stats.mean !== '—' ? Number((Number(stats.mean)-Number(previous.toFixed(2))).toFixed(2)) : null;
  return <div className="stats-overview">
    {!stats ? <p role="status">Loading overview…</p> : <>
      <section className="distribution-card">
        <div className="distribution-title">
          <button type="button" aria-label="Open detailed progress chart" onClick={onExpand}>Time distribution</button>
          <button type="button" className="metric-info" aria-haspopup="dialog" aria-label="Explain standard deviation" onClick={() => explain('deviation')}>σ {time(stats.deviation)}</button>
        </div>
        <strong className="overview-mean">{time(stats.mean)}</strong>
        {delta !== null ? <button type="button" className="overview-change metric-info" aria-haspopup="dialog" onClick={() => explain('comparison')}>
          {previous.toFixed(2)}s → <strong data-direction={Math.sign(delta)}>{delta === 0 ? 'No change' : Math.abs(delta).toFixed(2) + (delta < 0 ? 's faster' : 's slower')}</strong>
        </button> : <span className="stats-caption">{stats.count} completed · {rows.length} attempts</span>}
        <TimeBars rows={rows} />
      </section>
      <Gauges rows={rows} stats={stats} averageFluency={snapshot.averageFluency} explain={explain} />
      {topic && <MetricHelp topic={topic} stats={stats} previous={previous} count={rows.length} onClose={closeHelp} />}
      <div className="overview-awards">
        <button type="button" className="open-records" aria-label="Open records" onClick={onRecords}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 3h12v5q0 8-6 8T6 8z M6 5H2q0 8 6 8 M18 5h4q0 8-6 8 M12 16v4 M7 22h10l-1-2H8z"/>
        </svg>
        </button>
        {[['Best',stats.best],['Best ao5',stats.bestAo5],['Best ao12',stats.bestAo12]].map(([label,value]) =>
          <div key={label}><span>{label}</span><strong>{time(value)}</strong></div>)}
      </div>

    </>}
  </div>;
}
