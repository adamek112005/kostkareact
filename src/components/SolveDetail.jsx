import { useState } from 'react';
import { formatSolveTime } from '../domain/statistics.js';
import Notice from './Notice.jsx';
import SolvePhaseCards from './SolvePhaseCards.jsx';

function decodeMoves(moves) {
  if (Array.isArray(moves)) return moves.map(item => typeof item === 'string' ? { m: item, t: 0 } : item);
  return String(moves || '').trim().split(/\s+/).filter(Boolean).map(token => {
    const [m, time] = token.split('@');
    return { m, t: Number(time) || 0 };
  });
}

export function SolveDetailHeader({ solve, onClose, onReuseScramble }) {
  return <>
    <div className="section-heading"><h2>{formatSolveTime(solve)} {solve.manual ? '(Manual)' : `(${solve.count} moves, ${solve.tps} TPS)`}</h2><button aria-label="Close solve analysis" onClick={onClose}>✕</button></div>
    <p>Scramble: <code>{solve.scramble || '—'}</code> {solve.scramble && <button onClick={onReuseScramble} title="Repeat this scramble" aria-label="Repeat this scramble">↩</button>}</p>
  </>;
}

export function SolveDetailActions({ solve, onUpdate, onDelete, onError }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  function perform(action) { try { action(); } catch { onError?.('Could not save the change.'); } }
  return <div className="csv-actions">
    <button aria-pressed={Boolean(solve.plus2)} onClick={() => perform(() => onUpdate({ plus2: !solve.plus2 }))}>+2</button>
    <button aria-pressed={Boolean(solve.dnf)} onClick={() => perform(() => onUpdate({ dnf: !solve.dnf }))}>DNF</button>
    <button onClick={() => confirmDelete ? perform(onDelete) : setConfirmDelete(true)}>{confirmDelete ? 'Confirm delete' : 'Delete'}</button>
    {!solve.manual && <button onClick={() => navigator.clipboard?.writeText(decodeMoves(solve.moves).map(move => move.m).join(' '))}>Copy moves</button>}
  </div>;
}

export default function SolveDetail({ solve, onClose, onUpdate, onDelete, onReuseScramble }) {
  const [error, setError] = useState('');
  return <section className="card" aria-label="Solve details">
    <SolveDetailHeader solve={solve} onClose={onClose} onReuseScramble={onReuseScramble} />
    <SolveDetailActions solve={solve} onUpdate={onUpdate} onDelete={onDelete} onError={setError} />
    {(solve.manual || !(Array.isArray(solve.moves) ? solve.moves.length : String(solve.moves || '').trim())) && <p className="data-unavailable">Move data unavailable for this solve.</p>}
    {solve.timingApproximate && <p className="data-unavailable">Some recovered moves have approximate timing; stage statistics may be less precise.</p>}
    <SolvePhaseCards solve={solve} />
    {error && <Notice role="alert" key={error}>{error}</Notice>}
  </section>;
}
