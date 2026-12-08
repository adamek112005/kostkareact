import { useMemo } from 'react';
import { formatSolveTime } from '../domain/statistics.js';
import { sortSolveEntries } from '../domain/solveList.js';

const PAGE_SIZE = 500;
export default function SolveList({ solves, reload, onSelect, sortBy, setSortBy, direction, setDirection, page, setPage, includeDnf, setIncludeDnf }) {
  const ordered = useMemo(() => sortSolveEntries(solves, sortBy, direction).filter(entry => includeDnf || !entry.solve.dnf), [solves, sortBy, direction, includeDnf]);
  const pages = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  const rows = ordered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const pagination = <div className="solve-pagination"><button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button><span>Page {currentPage + 1} of {pages}</span><button type="button" disabled={currentPage >= pages - 1} onClick={() => setPage(currentPage + 1)}>Next</button></div>;
  return <><div className="solve-list-controls"><button onClick={reload}>Refresh</button><label>Sort by <select value={sortBy} onChange={event => { const key = event.target.value; setSortBy(key); setDirection(key === 'index' ? 'desc' : 'asc'); setPage(0); }}><option value="index">Index</option><option value="time">Time</option><option value="moves">Moves</option><option value="tps">TPS</option></select></label><button onClick={() => { setDirection(direction === 'asc' ? 'desc' : 'asc'); setPage(0); }} aria-label={`Sort ${direction === 'asc' ? 'descending' : 'ascending'}`}>{direction === 'asc' ? 'Ascending ↑' : 'Descending ↓'}</button><label><input type="checkbox" checked={includeDnf} onChange={event => { setIncludeDnf(event.target.checked); setPage(0); }} /> Include DNF</label></div>
    {ordered.length ? <>{pagination}<ul className="solves">{rows.map(({ solve, index, number }) => <li key={`${solve.id ?? 'solve'}-${index}`}><button className="solve-button" onClick={() => onSelect(solve.id)}><span>#{number}</span><strong>{formatSolveTime(solve)}</strong><span>{solve.manual || solve.count == null ? '—' : solve.count} moves</span><span>{solve.manual || solve.tps == null ? '—' : solve.tps} TPS</span></button></li>)}</ul>{pagination}</> : <p>{solves.length ? 'No solves match this filter.' : 'No solves yet.'}</p>}
  </>;
}
