import HomeIcon from './HomeIcon.jsx';
import { lazy, Suspense, useState } from 'react';
import Notice from './Notice.jsx';
import SolvePhaseCards from './SolvePhaseCards.jsx';
import Modal from './Modal.jsx';

const Reconstruction = lazy(() => import('./Reconstruction.jsx'));

export function SolveDetailHeader({ solve, onClose, onReuseScramble }) {
  const date = typeof solve.solvedAt === 'string' ? new Date(solve.solvedAt) : null;
  const dateLabel = date && Number.isFinite(date.getTime()) ? date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null;
  return <>
    <div className="section-heading"><h2>Solve breakdown</h2><button aria-label="Close solve analysis" onClick={onClose}><HomeIcon name="Close" /></button></div>
    {dateLabel && <p className="solve-recorded-date">Solved: <time dateTime={solve.solvedAt}>{dateLabel}</time></p>}
    <div className="solve-scramble"><span>Scramble: <code>{solve.scramble || '—'}</code></span>{solve.scramble && <button className="repeat-scramble-button" onClick={onReuseScramble} title="Repeat this scramble" aria-label="Repeat this scramble"><HomeIcon name="Restart" /></button>}</div>
  </>;
}

export function SolveDetailActions({ solve, onUpdate, onDelete, onError, onReconstruction }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  async function perform(action) { try { await action(); } catch { onError?.('Could not save the change.'); } }
  return <div className="csv-actions solve-actions">
    <button aria-pressed={Boolean(solve.plus2)} onClick={() => perform(() => onUpdate({ plus2: !solve.plus2 }))}>+2</button>
    <button aria-pressed={Boolean(solve.dnf)} onClick={() => perform(() => onUpdate({ dnf: !solve.dnf }))}>DNF</button>
    <button className={confirmDelete ? "danger-solid" : "danger-soft"} onClick={() => confirmDelete ? perform(onDelete) : setConfirmDelete(true)}><HomeIcon name="Trash" />{confirmDelete ? 'Confirm delete' : 'Delete'}</button>
    {onReconstruction && <button className="reconstruction-action" onClick={onReconstruction}><HomeIcon name="Play" />Reconstruction</button>}
  </div>;
}

export default function SolveDetail({ solve, onClose, onUpdate, onDelete, onReuseScramble, texture }) {
  const [error, setError] = useState('');
  const [showReconstruction, setShowReconstruction] = useState(false);
  return <section className="card" aria-label="Solve details">
    <SolveDetailHeader solve={solve} onClose={onClose} onReuseScramble={onReuseScramble} />
    <SolveDetailActions solve={solve} onUpdate={onUpdate} onDelete={onDelete} onError={setError} onReconstruction={() => setShowReconstruction(true)} />
    {(solve.manual || !(Array.isArray(solve.moves) ? solve.moves.length : String(solve.moves || '').trim())) && <p className="data-unavailable">Move data unavailable for this solve.</p>}
    {solve.timingApproximate && <p className="data-unavailable">Some recovered moves have approximate timing; stage statistics may be less precise.</p>}
    <SolvePhaseCards solve={solve} />
    {error && <Notice role="alert" key={error}>{error}</Notice>}
    {showReconstruction && <Modal title="Reconstruction" className="reconstruction-window" onClose={() => setShowReconstruction(false)}><Suspense fallback={<p>Loading reconstruction…</p>}><Reconstruction solve={solve} texture={texture} onUpdate={onUpdate} /></Suspense></Modal>}
  </section>;
}
