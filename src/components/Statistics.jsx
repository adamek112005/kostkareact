import { memo, useEffect, useMemo, useState } from 'react';
import ProgressChart from './ProgressChart.jsx';
import { statisticsCache } from '../domain/statisticsCache.js';
import { OLL_CASES, PLL_CASES, F2L_CASES } from '../domain/algorithms.js';
import CaseImage from './CaseImage.jsx';

const sets = [{ name: 'OLL', items: OLL_CASES, id: 22 }, { name: 'PLL', items: PLL_CASES, id: 'T' }, { name: 'F2L', items: F2L_CASES, id: 4 }];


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
