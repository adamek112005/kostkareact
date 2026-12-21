import { COLUMNS, MAX_RECENT } from '../domain/recentColumns.js';

import HomeIcon from './HomeIcon.jsx';
export default function RecentColumns({ tiles, update }) {
  function move(index, delta) {
    const order = [...tiles.columns];
    order.splice(index + delta, 0, ...order.splice(index, 1));
    update('columns', order);
  }
  return <div className="recent-columns">
    <label className="recent-count">Recent solves
      <select aria-label="Number of recent solves" value={tiles.recentCount} onChange={event => update('recentCount', Number(event.target.value))}>
        {Array.from({ length: MAX_RECENT }, (_, i) => <option key={i} value={i+1}>{i+1}</option>)}
      </select>
    </label>
    <strong>Columns</strong>
    {tiles.columns.map((key, index) => <div key={key}>
      <label><input type="checkbox" checked={tiles[key]} onChange={event => update(key, event.target.checked)} />{COLUMNS[key]}</label>
      <button type="button" aria-label={'Move ' + COLUMNS[key] + ' left'} disabled={!index} onClick={() => move(index,-1)}><HomeIcon name="Arrow" /></button>
      <button type="button" aria-label={'Move ' + COLUMNS[key] + ' right'} disabled={index === tiles.columns.length-1} onClick={() => move(index,1)}><HomeIcon name="Arrow" reverse /></button>
    </div>)}
    {!tiles.columns.some(key => tiles[key]) && <small>Rows hidden. Show more still opens all solves.</small>}
  </div>;
}
