import { useEffect, useMemo, useRef } from 'react';
import { formatSolveTime } from '../domain/statistics.js';
import { sortSolveEntries } from '../domain/solveList.js';

const PAGE_SIZE = 500;

export default function SolveList({ solves, onSelect, sortBy, setSortBy, direction, setDirection, page, setPage, includeDnf, setIncludeDnf }) {
  const listRef = useRef(null);
  const ordered = useMemo(() => sortSolveEntries(solves, sortBy, direction).filter(entry => includeDnf || !entry.solve.dnf), [solves, sortBy, direction, includeDnf]);
  const pages = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  const rows = ordered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [currentPage, sortBy, direction, includeDnf]);

  return <div className="solve-list-content">
    <div className="solve-list-controls">
      <label className="solve-sort-field">Sort by
        <select value={sortBy} onChange={event => { const key = event.target.value; setSortBy(key); setDirection(key === 'index' ? 'desc' : 'asc'); setPage(0); }}>
          <option value="index">Index</option><option value="time">Time</option><option value="moves">Moves</option><option value="tps">TPS</option>
        </select>
      </label>
      <button type="button" className="solve-sort-direction" onClick={() => { setDirection(direction === 'asc' ? 'desc' : 'asc'); setPage(0); }} aria-label={`Sort ${direction === 'asc' ? 'descending' : 'ascending'}`}>
        {direction === 'asc' ? 'ASC ↑' : 'DESC ↓'}
      </button>
      <label className="solve-dnf-filter"><span>Include DNF</span><span className="solve-dnf-switch"><input type="checkbox" checked={includeDnf} onChange={event => { setIncludeDnf(event.target.checked); setPage(0); }} /></span></label>
    </div>
    {ordered.length ? <>
      <div className="solve-list-scroll" ref={listRef} role="region" aria-label="Solve results" tabIndex={0}>
        <ul className="solves">{rows.map(({ solve, index, number }) => <li key={`${solve.id ?? 'solve'}-${index}`}>
          <button type="button" className={`solve-button${solve.dnf ? ' is-dnf' : ''}`} onClick={() => onSelect(solve.id)}>
            <span>#{number}</span><strong>{formatSolveTime(solve)}</strong><span>{solve.manual || solve.count == null ? '—' : solve.count} moves</span><span>{solve.manual || solve.tps == null ? '—' : solve.tps} TPS</span><span className="solve-row-chevron" aria-hidden="true">›</span>
          </button>
        </li>)}</ul>
      </div>
      <div className="solve-pagination"><button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button><span>Page {currentPage + 1} of {pages}</span><button type="button" disabled={currentPage >= pages - 1} onClick={() => setPage(currentPage + 1)}>Next</button></div>
    </> : <p>{solves.length ? 'No solves match this filter.' : 'No solves yet.'}</p>}
  </div>;
}
