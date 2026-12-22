import TileFrame from './TileFrame.jsx';
import { recentDate } from '../domain/recentColumns.js';
import { formatSolveTime } from '../domain/statistics.js';

const example = { time: 11.9, count: 62, tps: 5.21, solvedAt: '2026-03-15T12:00:00Z' };
const shortDate = new Intl.DateTimeFormat(undefined, { day: '2-digit', month: '2-digit', year: '2-digit' });

function DateCell({ solve }) {
  const date = recentDate(solve);
  return date ? <time className="recent-solve-meta" dateTime={date.toISOString()} title={date.toLocaleString()}>{shortDate.format(date)}</time> :
    <span className="recent-solve-meta" title="Date unavailable">—</span>;
}

export default function RecentRows({ solves, tiles, editing, pending, item, onOpen, style }) {
  if (style?.hidden) return null;
  const columns = tiles.columns.filter(key => tiles[key]);
  if (!columns.length) return editing ? <button {...item('result')}>Choose columns</button> : null;
  if (!solves.length && !editing) return <p>No solves yet.</p>;
  const rows = solves.length ? solves.slice(0,tiles.recentCount) : [example];
  const tracks = columns.map(key => key === 'showId' ? 'minmax(0,var(--id-track, 1fr))' : 'minmax(0,1fr)').join(' ');
  const props = item('result', { '--tracks': tracks });
  const shape = props['data-shape'];
  return <ul className="recent-solves-grid" data-layout={shape} style={{ '--card-scale': (style?.size ?? 100) / 100, '--cell-count': columns.length }}>{rows.map((solve, index) => {
    const cells = {
      showId: <span key="id" className="recent-solve-top">#{(solves.length || 1) - index}</span>,
      showDate: <DateCell key="date" solve={solve} />,
      showTime: <strong key="time" className="recent-solve-time">{formatSolveTime(solve)}</strong>,
      showMoves: <span key="moves" className="recent-solve-meta">{solve.manual ? '—' : solve.count ?? 0} moves</span>,
      showTps: <span key="tps" className="recent-solve-meta">{solve.manual ? '—' : solve.tps ?? 0} TPS</span>,
    };
    return <li key={solve.id ?? index}>
      <button {...props} data-columns={columns.length}
        className="recent-solve-card" data-penalty={solve.dnf ? "dnf" : solve.plus2 ? "plus" : undefined} onClick={() => onOpen(solve.id)}>
        <TileFrame shape={shape} radius={style?.radius} />
        {columns.map(key => cells[key])}
        {pending && !index && <small style={{gridColumn:'1/-1'}}>Saving…</small>}
      </button>
    </li>;
  })}</ul>;
}
