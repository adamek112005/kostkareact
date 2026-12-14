import { memo, useEffect, useMemo, useState } from 'react';
import { formatSolveTime } from '../domain/statistics.js';
import { chartEntries, chartGeometry } from '../domain/statisticsChart.js';
import { statisticsCache } from '../domain/statisticsCache.js';
import { OLL_CASES, PLL_CASES, F2L_CASES } from '../domain/algorithms.js';
import CaseImage from './CaseImage.jsx';

const sets = [{ name: 'OLL', items: OLL_CASES, id: 22 }, { name: 'PLL', items: PLL_CASES, id: 'T' }, { name: 'F2L', items: F2L_CASES, id: 4 }];

function ProgressChart({ solves }) {
  const [range, setRange] = useState(50);
  const [selection, setSelection] = useState(null);
  const entries = useMemo(() => chartEntries(solves, range), [solves, range]);
  const geometry = useMemo(() => chartGeometry(entries), [entries]);
  const selected = entries[Math.min(selection ?? entries.length - 1, entries.length - 1)];
  const values = entries.map(entry => entry.time).filter(Number.isFinite);
  const best = values.length ? Math.min(...values).toFixed(2) + 's' : '—';
  function selectAt(event) {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.round(Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * (entries.length - 1));
    setSelection(index);
    return entries[index];
  }
  function onKeyDown(event) {
    const current = Math.min(selection ?? entries.length - 1, entries.length - 1);
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      setSelection(Math.max(0, Math.min(entries.length - 1, current + (event.key === 'ArrowLeft' ? -1 : 1))));
    }
  }
  return <section className="stats-progress card">
    <div className="stats-section-heading"><div><h3>Progress</h3><span className="stats-caption">Solve time · seconds</span></div><div className="stats-ranges" aria-label="Chart range">{[50, 100, 'all'].map(value => <button key={value} type="button" aria-pressed={range === value} onClick={() => { setRange(value); setSelection(null); }}>{value === 'all' ? 'All' : value}</button>)}</div></div>
    {!entries.length ? <p className="stats-empty">Complete a solve to see your progress.</p> : <>
      <div className="stats-graph"><div className="stats-y-labels"><span>{geometry.max.toFixed(1)}s</span><span>{((geometry.min + geometry.max) / 2).toFixed(1)}s</span><span>{geometry.min.toFixed(1)}s</span></div>
        <svg viewBox="-8 -2 616 164" preserveAspectRatio="none" role="slider" tabIndex="0" aria-label="Solve progress. Use arrow keys to select a solve." aria-valuemin="1" aria-valuemax={entries.length} aria-valuenow={(selection ?? entries.length - 1) + 1} aria-valuetext={selected ? `Solve ${selected.number}: ${formatSolveTime(selected.solve)}` : ''} onKeyDown={onKeyDown} onPointerMove={event => { if (event.pointerType === 'mouse') selectAt(event); }} onPointerDown={selectAt}>
          {[10, 80, 150].map(y => <line key={y} x1="0" x2="600" y1={y} y2={y} className="stats-grid-line" vectorEffect="non-scaling-stroke" />)}
          {geometry.segments.map((segment, i) => <polyline key={i} points={segment.map(point => `${point.x},${point.y}`).join(' ')} className="stats-chart-line" vectorEffect="non-scaling-stroke" />)}
          {geometry.points.map(point => <circle key={point.number} cx={point.x} cy={point.y} r={point.time === null ? 4 : 2.5} className={point.time === null ? 'stats-chart-dnf' : 'stats-chart-point'} vectorEffect="non-scaling-stroke" />)}
        </svg></div><div className="stats-x-labels"><span>#{entries[0].number}</span><span>Solves</span><span>#{entries.at(-1).number}</span></div>
      <div className="stats-chart-foot"><span>{selected ? <>#{selected.number} <strong>{formatSolveTime(selected.solve)}{selected.solve.dnf ? '' : 's'}</strong></> : '—'}</span><span>Best in range <strong>{best}</strong></span></div>
      {entries.some(entry => entry.time === null) && <p className="stats-chart-note">Red markers indicate DNF or unavailable times.</p>}
    </>}
  </section>;
}

function Statistics({ solves, onOpenSet }) {
  const [snapshot, setSnapshot] = useState(null);
  useEffect(() => {
    let active = true;
    statisticsCache.statistics(solves).then(value => { if (active) setSnapshot({ solves, ...value }); });
    return () => { active = false; };
  }, [solves]);
  if (!snapshot || snapshot.solves !== solves) return <p>Loading statistics…</p>;
  const { stats, averageFluency } = snapshot;
  const groups = [
    ['Times', [['Solves', stats.count], ['Best', stats.best], ['Worst', stats.worst], ['Mean', stats.mean], ['Median', stats.median]]],
    ['Best averages', [['ao5', stats.bestAo5], ['ao12', stats.bestAo12], ['ao50', stats.bestAo50], ['ao100', stats.bestAo100]]],
  ];
  return <div className="statistics-dashboard"><ProgressChart solves={solves} />
    <section className="stats-dashboard-section"><div className="stats-section-heading"><h3>At a glance</h3><span className="stats-caption">All solves</span></div><div className="stats-glance-grid">
      <div className="stats-glance stats-glance-turning"><span>Turning</span><strong>{stats.tps === '—' ? '—' : `${stats.tps} TPS`}</strong><small>{stats.moves === '—' ? 'No move data' : `${stats.moves} moves avg.`}</small></div>
      <div className="stats-glance stats-glance-fluency"><span>Fluency</span><strong>{averageFluency}</strong><small>average of available solves</small></div>
      <div className="stats-glance stats-glance-consistency"><span>Consistency</span><strong>{stats.deviation === '—' ? '—' : `${stats.deviation}s`}</strong><small>standard deviation</small></div>
    </div></section>
    <section className="stats-dashboard-section"><div className="stats-section-heading"><h3>Algorithms</h3><span className="stats-caption">Choose a set</span></div><div className="stats-set-grid">{sets.map(({ name, items, id }) => <button type="button" className="stats-set" key={name} onClick={() => onOpenSet(name)}><span className="stats-set-image"><CaseImage set={name} item={items.find(item => item.id === id)} /></span><strong>{name}</strong><small>{items.length} cases</small></button>)}</div></section>
    <section className="stats-dashboard-section"><h3>All statistics</h3><div className="stats-detail-groups">{groups.map(([title, entries]) => <div className="stats-detail-group" key={title}><h4>{title}</h4><dl className="stats">{entries.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div>)}</div></section>
  </div>;
}
export default memo(Statistics);
