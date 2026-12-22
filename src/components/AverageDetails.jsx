import { useState } from 'react';
import { effectiveTime, formatSolveTime } from '../domain/statistics.js';
import Modal from './Modal.jsx';
import HomeIcon from './HomeIcon.jsx';
import './averageDetails.css';

function AverageTrend({ items, value }) {
  // DNF breaks the line rather than plotting an artificial time.
  const times = items.map(({ solve }) => solve.dnf ? NaN : effectiveTime(solve)).reverse();
  const valid = times.filter(Number.isFinite);
  if (valid.length < 2) return null;
  const min = Math.min(...valid), range = Math.max(...valid) - min;
  const x = i => 5 + i * 150 / (times.length - 1);
  const y = time => range ? 51 - 42 * (time - min) / range : 30;
  const path = times.map((time,i) => Number.isFinite(time)
    ? (Number.isFinite(times[i-1]) ? 'L' : 'M') + x(i) + ' ' + y(time) : '').join(' ');
  return <svg viewBox="0 0 160 60" aria-hidden="true">
    {Number.isFinite(Number(value)) && <path d={'M0 '+y(Number(value))+'h160'} stroke="var(--subtle)" strokeDasharray="3 4" opacity=".55" />}
    <path d={path} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
    {times.map((time,i) => Number.isFinite(time) && (times.length <= 12 || i === times.length-1 ||
      (!Number.isFinite(times[i-1]) && !Number.isFinite(times[i+1]))) &&
      <circle key={i} cx={x(i)} cy={y(time)} r="3.6" fill="currentColor" />)}
  </svg>;
}

export default function AverageDetails({ kind, summary, total, onClose, onSelect }) {
  const [filter, setFilter] = useState('All');
  const { items, value, needed } = summary;
  const count = items.length + (needed || 0);
  const trimmed = items.filter(item => item.excluded).length;
  const groups = { All:items, Included:items.filter(i => !i.excluded), Excluded:items.filter(i => i.excluded) };
  const visible = trimmed ? groups[filter] : items;
  const isBest = kind === 'Best';
  return <Modal title={isBest ? 'Best solve' : 'Average of ' + count} onClose={onClose} className="average-dialog">
    <div className="average-hero">
      <div>
        <span>{needed ? items.length + ' of ' + count + ' solves' : isBest ? 'Personal best' : kind}</span>
        <strong>{value}{Number.isFinite(Number(value)) && <small>s</small>}</strong>
      </div>
      <AverageTrend items={items} value={value} />
    </div>
    {!!needed && <p className="average-note">{needed} more {needed === 1 ? 'solve' : 'solves'} needed for {kind}.</p>}
    {!!trimmed && <>
      <div className="average-filters" role="group" aria-label="Filter solves">
        {Object.entries(groups).map(([name,group]) => <button key={name} aria-pressed={filter === name}
          onClick={() => setFilter(name)}>{name} <span>{group.length}</span></button>)}
      </div>
      <p className="average-note">{value === 'DNF' ? 'A DNF remains after trimming.' :
        trimmed === 2 ? 'The fastest and slowest solves are excluded.' :
        'The ' + trimmed/2 + ' fastest and ' + trimmed/2 + ' slowest solves are excluded.'}</p>
    </>}
    {visible.length ? <ul key={filter} className="average-rows">{visible.map(({solve,index,excluded,reason}) =>
      <li key={solve.id ?? index}>
        <button onClick={() => onSelect(solve.id)} data-excluded={excluded} data-penalty={solve.dnf ? 'dnf' : solve.plus2 ? 'plus' : undefined}>
          <span>#{total-index}</span><strong>{formatSolveTime(solve)}</strong>
          <span className="average-tag">{excluded ? (solve.dnf ? 'Excluded' : reason) : isBest ? 'Best' : needed ? 'Pending' : 'Included'}</span>
          <HomeIcon name="Chevron" reverse />
        </button>
      </li>)}</ul> : <p>No valid solves yet.</p>}
  </Modal>;
}
