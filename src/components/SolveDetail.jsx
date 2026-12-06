import { useMemo, useState } from 'react';
import { analyzeSteps } from '../domain/cubeEngine.js';
import { formatSolveTime } from '../domain/statistics.js';
import Notice from './Notice.jsx';
import { combineLastLayerSteps } from '../domain/stepStats.js';

function decodeMoves(moves) {
  if (Array.isArray(moves)) return moves.map(item => typeof item === 'string' ? { m: item, t: 0 } : item);
  return String(moves || '').trim().split(/\s+/).filter(Boolean).map(token => {
    const [m, time] = token.split('@');
    return { m, t: Number(time) || 0 };
  });
}

function Breakdown({ solve }) {
  const result = useMemo(() => {
    try { const moves = decodeMoves(solve.moves); return solve.manual || !moves.length ? null : combineLastLayerSteps(analyzeSteps({ ...solve, moves })); }
    catch { return null; }
  }, [solve]);
  if (!result) return <p>No CFOP breakdown is available for this solve.</p>;
  const seconds = value => `${(value / 1000).toFixed(2)}s`;
  const rows = [
    ['Time', step => seconds(step.time), seconds(result.total.time)],
    ['Recog.', step => step.kind === 'cross' ? '—' : seconds(step.rec), seconds(result.total.rec)],
    ['Exec.', step => seconds(step.exe), seconds(result.total.exe)],
    ['Sum', step => seconds(step.cum), seconds(result.total.time)],
    ['Turns', step => step.turns, result.total.turns],
    ['TPS', step => step.tps.toFixed(1), result.total.tps.toFixed(1)],
  ];
  return <div className="breakdown-scroll"><table className="breakdown"><thead><tr><th></th>{result.steps.map((step, index) => <th key={index}>{step.label}<small>{step.skipped ? 'skip' : step.chip || ''}</small></th>)}<th>Total</th></tr></thead><tbody>
    {rows.map(([label, render, total]) => <tr key={label}><th>{label}</th>{result.steps.map((step, index) => <td key={index}>{!step.done || (step.skipped && label !== 'Sum') ? '—' : render(step)}</td>)}<td>{total}</td></tr>)}
  </tbody></table></div>;
}

export default function SolveDetail({ solve, onClose, onUpdate, onDelete, onReuseScramble }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  function perform(action) { try { action(); } catch { setError('Could not save the change.'); } }
  return <section className="card" aria-label="Solve details">
    <div className="section-heading"><h2>{formatSolveTime(solve)} {solve.manual ? '(Manual)' : `(${solve.count} moves, ${solve.tps} TPS)`}</h2><button onClick={onClose}>Close</button></div>
    <p>Scramble: <code>{solve.scramble || '—'}</code> {solve.scramble && <button onClick={onReuseScramble} title="Reuse this scramble">↩</button>}</p>
    <Breakdown solve={solve} />
    {error && <Notice role="alert" key={error}>{error}</Notice>}
    <div className="csv-actions">
      <button aria-pressed={Boolean(solve.plus2)} onClick={() => perform(() => onUpdate({ plus2: !solve.plus2 }))}>+2</button>
      <button aria-pressed={Boolean(solve.dnf)} onClick={() => perform(() => onUpdate({ dnf: !solve.dnf }))}>DNF</button>
      <button onClick={() => confirmDelete ? perform(onDelete) : setConfirmDelete(true)}>{confirmDelete ? 'Confirm delete' : 'Delete'}</button>
      {!solve.manual && <button onClick={() => navigator.clipboard?.writeText(decodeMoves(solve.moves).map(move => move.m).join(' '))}>Copy moves</button>}
    </div>
  </section>;
}
