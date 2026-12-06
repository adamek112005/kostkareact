import { useState } from 'react';
import { formatSolveTime } from '../domain/statistics.js';
import Notice from './Notice.jsx';
import SolveStageChart from './SolveStageChart.jsx';

function decodeMoves(moves) {
  if (Array.isArray(moves)) return moves.map(item => typeof item === 'string' ? { m: item, t: 0 } : item);
  return String(moves || '').trim().split(/\s+/).filter(Boolean).map(token => {
    const [m, time] = token.split('@');
    return { m, t: Number(time) || 0 };
  });
}

export default function SolveDetail({ solve, onClose, onUpdate, onDelete, onReuseScramble }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  function perform(action) { try { action(); } catch { setError('Could not save the change.'); } }
  return <section className="card" aria-label="Solve details">
    <div className="section-heading"><h2>{formatSolveTime(solve)} {solve.manual ? '(Manual)' : `(${solve.count} moves, ${solve.tps} TPS)`}</h2><button onClick={onClose}>Close</button></div>
    <p>Scramble: <code>{solve.scramble || '—'}</code> {solve.scramble && <button onClick={onReuseScramble} title="Reuse this scramble">↩</button>}</p>
    <SolveStageChart solve={solve} showUnavailable />
    {error && <Notice role="alert" key={error}>{error}</Notice>}
    <div className="csv-actions">
      <button aria-pressed={Boolean(solve.plus2)} onClick={() => perform(() => onUpdate({ plus2: !solve.plus2 }))}>+2</button>
      <button aria-pressed={Boolean(solve.dnf)} onClick={() => perform(() => onUpdate({ dnf: !solve.dnf }))}>DNF</button>
      <button onClick={() => confirmDelete ? perform(onDelete) : setConfirmDelete(true)}>{confirmDelete ? 'Confirm delete' : 'Delete'}</button>
      {!solve.manual && <button onClick={() => navigator.clipboard?.writeText(decodeMoves(solve.moves).map(move => move.m).join(' '))}>Copy moves</button>}
    </div>
  </section>;
}
