import HomeIcon from './HomeIcon.jsx';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import ProgressChart from './ProgressChart.jsx';
import StatsOverview from './StatsOverview.jsx';
import { trainingStats } from '../domain/trainingStats.js';
import './statisticsView.css';
import TrainingStats from './TrainingStats.jsx';
import StatsRecords from './StatsRecords.jsx';
import StatsLibrary from './StatsLibrary.jsx';
import { statisticsCache } from '../domain/statisticsCache.js';

const tabs = ['Overview','Performance','Algorithms','Records'];

function useStatistics(rows, overview = false) {
  const [snapshot, setSnapshot] = useState(null);
  useEffect(() => {
    if (!rows) return;
    let active = true;
    statisticsCache.statistics(rows,overview).then(value => {
      if (active) setSnapshot({ rows, ...value });
    });
    return () => { active = false; };
  }, [rows,overview]);
  return snapshot?.rows === rows ? snapshot : null;
}

function Statistics({ sessions, scope, onScope, solves, onOpenSet, onReplay, children }) {
  const [custom,setCustom] = useState('100');
  const [choice,choose] = useState(() => {
    try {
      const saved = localStorage.getItem('cubert.stats.distribution.range');
      if (saved === 'all' || /^[1-9]\d{0,6}$/.test(saved) && Number(saved) <= 1000000) return saved;
    } catch { /* Optional preference */ }
    return '100';
  });
  const presets = ['50','100','500','1000','all'];
  const isCustom = !presets.includes(choice);
  const range = choice === 'custom' ? custom : choice;
  const valid = range === 'all' || /^[1-9]\d{0,6}$/.test(range) && Number(range) <= 1000000;
  useEffect(() => {
    if (valid) try { localStorage.setItem('cubert.stats.distribution.range',range); } catch { /* Session only */ }
  },[range,valid]);
  const [tab,setTab] = useState('Overview');

  const [chartRequest,setChartRequest] = useState(null);
  const rows = useMemo(() => range === 'all' || solves.length <= Number(range) ? solves : solves.slice(0,Number(range)), [solves,range]);
  const all = useStatistics(solves);
  const recent = useStatistics(rows === solves ? null : rows,true);
  const historyData = useMemo(() => trainingStats(solves),[solves]);
  const data = useMemo(() => rows === solves ? historyData : trainingStats(rows),[rows,solves,historyData]);
  const snapshot = rows === solves ? all : recent;
  const previous = useMemo(() => range !== 'all' && valid && solves.length >= 2*Number(range) ? solves.slice(Number(range),2*Number(range)) : null,[solves,range,valid]);
  const prior = useStatistics(tab === 'Performance' ? previous : null,'previous');
  const [manage,setManage] = useState(false);
  useEffect(() => {
    if (!manage) return;
    function outside(e) { if (!e.target.closest('.stats-manage')) setManage(false); }
    function escape(e) { if (e.key === 'Escape') { e.stopPropagation(); setManage(false); } }
    document.addEventListener('pointerdown',outside);
    window.addEventListener('keydown',escape,true);
    return () => { document.removeEventListener('pointerdown',outside); window.removeEventListener('keydown',escape,true); };
  },[manage]);
  const dashboard = useRef(null);
  function navigate(name) {
    setTab(name);
    dashboard.current.closest('.stats-overlay')?.scrollTo(0,0);
  }
  function expand() {
    setChartRequest(previous => ({ range, id: (previous?.id ?? 0) + 1 }));
    navigate('Performance');
  }
  return <div className="statistics-dashboard" data-view={tab} ref={dashboard}>
    <header className="stats-title">
      <h2>Statistics</h2>
      <div className="session-filters">
        {sessions && <label><i className="session-dot" style={{background:sessions.find(s=>s.id===scope)?.color || 'var(--accent)'}}/>
          <select aria-label="Statistics session" value={scope} onChange={e=>onScope(e.target.value)}>
            <option value="all">All sessions</option>
            {sessions.map(s=><option key={s.id} value={s.id}>{s.name}{s.archived?' (archived)':''}</option>)}
          </select>
        </label>}
      {['Overview','Performance'].includes(tab) && <select aria-label="Results range" value={isCustom ? 'custom' : choice} onChange={e => choose(e.target.value)}>
        {presets.map(n => <option key={n} value={n}>{n === 'all' ? 'All' : 'Last '+n}</option>)}
        <option value="custom">Custom</option>
      </select>}
      </div>
      <div className="stats-manage">
        <button type="button" aria-label="Manage solves" aria-expanded={manage} onClick={() => setManage(!manage)}><HomeIcon name="More" /></button>
        {manage && <div className="manage-popover" onChange={() => setManage(false)} onClick={e => { if (e.target.closest('button')) setManage(false); }}>{children}</div>}
      </div>
      <button type="button" onClick={() => history.back()} aria-label="Close statistics">
        <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l16 16M20 4L4 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      </button>
    </header>
    <nav className="stats-tabs" aria-label="Statistics views">
      {tabs.map(name => <button key={name} type="button" aria-pressed={tab === name} onClick={() => navigate(name)}>{name}</button>)}
    </nav>
    {isCustom && ['Overview','Performance'].includes(tab) && <label className="custom-count">Last attempts
      <input type="number" min="1" max="1000000" inputMode="numeric" value={range} onChange={e => { choose('custom'); setCustom(e.target.value); }} />
    </label>}
    {!valid && ['Overview','Performance'].includes(tab) && <p>Enter a whole number from 1 to 1,000,000.</p>}
    <div className="overview-page" hidden={tab !== 'Overview' || !valid}>
      <StatsOverview solves={solves} rows={rows} range={range} snapshot={snapshot} onExpand={expand} onRecords={() => navigate('Records')} />
    </div>
    <div hidden={tab !== 'Performance' || !valid} className="stats-stack">
      <ProgressChart key={scope+range+'-'+(chartRequest?.id || 0)} solves={solves} count={range} request={chartRequest} />
      <TrainingStats solves={solves} rows={rows} data={data} snapshot={snapshot} prior={prior} range={range} />
    </div>
    <div hidden={tab !== 'Algorithms'} className="stats-stack">
      <StatsLibrary solves={solves} active={tab === 'Algorithms'} snapshot={all} onOpenSet={onOpenSet} />
    </div>
    <div hidden={tab !== 'Records'} className="stats-stack">
      <StatsRecords solves={solves} records={historyData.records} snapshot={all} onReplay={onReplay} />
    </div>
  </div>;
}
export default memo(Statistics);
