import { useMemo, useState } from 'react';
import { useAlgorithmPreferences } from './AlgorithmPreferences.jsx';
import { inUse, manualLevel } from '../domain/algorithmPreferences.js';
import { browseCases } from '../domain/libraryBrowser.js';
import { levels } from '../domain/mastery.js';
import HomeIcon from './HomeIcon.jsx';
import { Coverage, LevelBadge } from './Mastery.jsx';
import CaseImage from './CaseImage.jsx';
import './libraryBrowser.css';

const defaults = { query: '', level: 'All', group: '', sort: 'idAsc' };
const orders = {
  idAsc: 'ID ↑', idDesc: 'ID ↓', timeAsc: 'Fastest first', timeDesc: 'Slowest first',
  countDesc: 'Most seen', countAsc: 'Least seen',
};

function Icon({ path }) {
  return <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>;
}

export default function LibraryBrowser({ set, items, advanced, switchTab, mastery, stats, loading, openCase }) {
  const [filters, setFilters] = useState(defaults);
  const [more, setMore] = useState(false);
  const f2l = set === 'F2L';
  const groups = useMemo(() => [...new Set(items.map(item => item.group))], [items]);
  const { preferences } = useAlgorithmPreferences();
  const rows = useMemo(() => browseCases(items, set, stats, mastery, filters, preferences), [items, set, stats, mastery, filters, preferences]);
  const { query, group, level, sort } = filters;
  const visibleGroups = f2l ? [...new Set(rows.map(item => item.group))] : [''];
  const change = patch => setFilters(old => ({ ...old, ...patch }));
  const sortControl = <select aria-label="Sort cases" value={sort} onChange={e => change({ sort: e.target.value })}>
    {Object.entries(orders).filter(([id]) => !f2l || id.startsWith('id')).map(([id,label]) =>
      <option key={id} value={id}>{id.startsWith('id') ? 'Sort by ' : ''}{label}</option>)}
  </select>;

  return <section className="library-browser" aria-label={set + ' library'}>
    <header>
      <button aria-label="Back to algorithms" onClick={() => history.back()}><Icon path="M15 4L7 12L15 20" /></button>
      <h2>{set}</h2>
      <span aria-live="polite">{rows.length !== items.length && rows.length + ' / '}{items.length} cases</span>
      <button aria-label="Close library" onClick={() => history.back()}><Icon path="M4 4L20 20M20 4L4 20" /></button>
    </header>
    {f2l ? <div className="library-tabs" aria-label="F2L sets">
      {[false,true].map(value => <button key={String(value)} aria-pressed={advanced === value}
        onClick={() => switchTab(value)}>{value ? 'Advanced' : 'Basic'} F2L</button>)}
    </div> : <>
      <div className="library-summary"><Coverage counts={mastery} only={set} /></div>
      <div className="library-tabs" aria-label="Mastery level">
        {['All', ...levels].map(name => <button key={name} disabled={!mastery && name !== 'All'}
          aria-pressed={level === name} onClick={() => change({ level: name })}>{name}</button>)}
      </div>
    </>}
    <div className="library-search">
      <Icon path="M16 16L21 21M18 10.5A7.5 7.5 0 1 1 3 10.5A7.5 7.5 0 1 1 18 10.5"/>
      <input type="search" aria-label={'Search ' + set + ' cases'} placeholder={'Search ' + set + ' cases'}
        value={query} onChange={e => change({ query: e.target.value })} />
      <button aria-label="Case filters" aria-expanded={more} onClick={() => setMore(!more)}>
        <Icon path="M3 5H21M6 12H18M9 19H15"/>
      </button>
    </div>
    {more && <div className="library-options">
      {f2l ? <select aria-label="Case group" value={group} onChange={e => change({ group:e.target.value })}>
        <option value="">All groups</option>{groups.map(g => <option key={g}>{g}</option>)}
      </select> : <select aria-label="Occurrences" value={filters.seen || ''} onChange={e => change({seen:e.target.value})}>
        <option value="">All occurrences</option><option value="yes">Seen in solves</option><option value="no">Never seen</option>
      </select>}
      <label className="settings-toggle-row">In use<input type="checkbox" role="switch" checked={!!filters.used} onChange={e => change({ used: e.target.checked })} /></label>
      <button onClick={() => setFilters(defaults)}>Reset</button>
    </div>}
    <div className="library-order">
      <strong>{f2l ? group || 'All groups' : level === 'All' ? 'All cases' : level}
        {filters.seen && <small>{filters.seen === 'yes' ? ' · Seen' : ' · Never seen'}</small>}
        {filters.used && <small> · In use</small>}
      </strong>
      {sortControl}
    </div>
    {loading && !f2l && <p role="status">Analyzing solves…</p>}
    {!rows.length && !(loading && !f2l) && <div className="library-empty">No matching cases. <button onClick={() => setFilters(defaults)}>Clear filters</button></div>}
    {visibleGroups.map(g => {
      const cases = f2l ? rows.filter(item => item.group === g) : rows;
      if (!cases.length) return null;
      return <div key={g}>
        {f2l && !group && <h3>{g}<span>{cases.length}</span></h3>}
        <div className="algorithm-grid">{cases.map(item => {
          const entry = stats.get(String(item.id));
          const label = item.advanced ? item.name : set + ' ' + item.id;
          return <button className="algorithm-case" key={item.id} onClick={() => openCase(item)} title={item.name || label}>
            <span className="library-image"><CaseImage instant set={set} item={item} /></span>
            <strong>{label}{item.algs.some(alg => inUse(preferences,set,item,alg)) && <span aria-label="In use"><HomeIcon name="Check" /></span>}</strong>
            {f2l && <small>{manualLevel(preferences,set,item)}</small>}
            {!f2l && <>
              <LevelBadge set={set} id={item.id} counts={mastery} />
              <small>{loading ? '…' : sort.startsWith('time') ? entry?.mean ? (entry.mean/1000).toFixed(2)+'s avg' : 'No time' : '× ' + (entry?.count ?? 0)}</small>
            </>}
          </button>;
        })}</div>
      </div>;
    })}
    {f2l && <p className="stats-caption">F2L statistics are unavailable until cube orientation is tracked.</p>}
  </section>;
}
