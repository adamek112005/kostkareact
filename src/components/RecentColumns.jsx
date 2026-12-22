import { useState } from 'react';
import Modal from './Modal.jsx';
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
      <RecentCountSelect value={tiles.recentCount} onChange={value => update('recentCount', value)} />
    </label>
    <strong>Columns</strong>
    {tiles.columns.map((key, index) => <div key={key}>
      <label className="home-check"><input type="checkbox" checked={tiles[key]} onChange={event => update(key, event.target.checked)} />{COLUMNS[key]}</label>
      <button type="button" aria-label={'Move ' + COLUMNS[key] + ' left'} disabled={!index} onClick={() => move(index,-1)}><HomeIcon name="Arrow" /></button>
      <button type="button" aria-label={'Move ' + COLUMNS[key] + ' right'} disabled={index === tiles.columns.length-1} onClick={() => move(index,1)}><HomeIcon name="Arrow" reverse /></button>
    </div>)}
    {!tiles.columns.some(key => tiles[key]) && <small>Rows hidden. Show more still opens all solves.</small>}
  </div>;
}

function RecentCountSelect({ value, onChange, disabled }) {
  return <select disabled={disabled} aria-label="Number of recent solves" value={value} onChange={event => onChange(Number(event.target.value))}>
        {Array.from({ length: MAX_RECENT }, (_, i) => <option key={i} value={i+1}>{i+1}</option>)}
      </select>;
}

export function RecentCountDialog({ value, onChange, onClose }) {
  const [draft, setDraft] = useState(String(value));
  const count = Number(draft);
  const valid = Number.isInteger(count) && count >= 1 && count <= MAX_RECENT;
  const adjust = delta => setDraft(String(Math.max(1, Math.min(MAX_RECENT, count + delta))));
  return <Modal title="Recent solves" className="recent-limit" onClose={onClose}>
    <form onSubmit={event => { event.preventDefault(); if (valid) onChange(count); }}>
      <label htmlFor="recent-limit-value">Results on the home screen</label>
      <div className="limit-stepper">
        <button type="button" aria-label="Show fewer" disabled={count <= 1} onClick={() => adjust(-1)}>−</button>
        <input id="recent-limit-value" inputMode="numeric" autoComplete="off" maxLength={2}
          value={draft} onFocus={event => event.target.select()} onChange={event => {
            if (/^[0-9]*$/.test(event.target.value)) setDraft(event.target.value);
          }} />
        <button type="button" aria-label="Show more results" disabled={count >= MAX_RECENT} onClick={() => adjust(1)}>+</button>
      </div>
      <div className="limit-presets" role="group" aria-label="Quick choices">
        {[5,10,15,20,MAX_RECENT].map(n => <button key={n} type="button" aria-pressed={count === n}
          onClick={() => setDraft(String(n))}>{n}</button>)}
      </div>
      <button className="limit-apply" disabled={!valid}>{valid ? 'Apply' : 'Enter 1–' + MAX_RECENT}</button>
    </form>
  </Modal>;
}
