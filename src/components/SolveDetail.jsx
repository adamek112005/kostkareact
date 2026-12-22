import HomeIcon from './HomeIcon.jsx';
import { lazy, Suspense, useState } from 'react';
import Notice from './Notice.jsx';
import SolvePhaseCards from './SolvePhaseCards.jsx';
import { formatSolveTime } from '../domain/statistics.js';
import './solveBreakdown.css';
const BreakdownCase = lazy(() => import('./Algorithms.jsx').then(module => ({ default: module.BreakdownCase })));
import Modal from './Modal.jsx';

const Reconstruction = lazy(() => import('./Reconstruction.jsx'));

export function SolveDetailHeader({ solve, onClose, index, focused }) {
  const date = typeof solve.solvedAt === 'string' ? new Date(solve.solvedAt) : null;
  const dateLabel = date && Number.isFinite(date.getTime()) ? date.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  return <>
    <div className="section-heading"><h2>Solve breakdown</h2><button aria-label="Close solve analysis" onClick={onClose}><HomeIcon name="Close" /></button></div>
    <div className="sb-meta">{[index > 0 && '#' + index, focused ? formatSolveTime(solve) + (solve.dnf ? '' : 's') : dateLabel].filter(Boolean).join(' · ')}</div>
  </>;
}

export function SolveDetailActions({ onMove, solve, onUpdate, onDelete, onError, onReconstruction }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  async function perform(action) { try { await action(); } catch { onError?.('Could not save the change.'); } }
  return <div className="csv-actions solve-actions">
    <button aria-pressed={Boolean(solve.plus2)} onClick={() => perform(() => onUpdate({ plus2: !solve.plus2 }))}>+2</button>
    <button aria-pressed={Boolean(solve.dnf)} onClick={() => perform(() => onUpdate({ dnf: !solve.dnf }))}>DNF</button>
    <button className={confirmDelete ? "danger-solid" : "danger-soft"} onClick={() => confirmDelete ? perform(onDelete) : setConfirmDelete(true)}><HomeIcon name="Trash" />{confirmDelete ? 'Confirm delete' : 'Delete'}</button>
    {onMove && <button onClick={onMove}><HomeIcon name="Folder"/>Move to session</button>}
    {onReconstruction && <button className="reconstruction-action" onClick={onReconstruction}><HomeIcon name="Play" />Reconstruction</button>}
  </div>;
}

export default function SolveDetail({ onMove, solve, solves = [], onUpdateSolve, onClose, onUpdate, onDelete, onReuseScramble, texture }) {
  const [error, setError] = useState('');
  const [showReconstruction, setShowReconstruction] = useState(false);
  const [focused, setFocused] = useState(false);
  const [caseInfo, setCaseInfo] = useState(null);
  const position = solves.indexOf(solve);
  return <section className="card sb" aria-label="Solve details">
    <SolveDetailHeader solve={solve} onClose={onClose} index={position < 0 ? null : solves.length - position} focused={focused} />
    <SolvePhaseCards solve={solve} solves={solves} position={position} onFocusStage={setFocused} onReplay={setShowReconstruction} onCase={setCaseInfo} />
    {solve.scramble && <div className="sb-scramble"><details><summary>Scramble</summary><code>{solve.scramble}</code></details><button aria-label="Repeat this scramble" title="Repeat this scramble" onClick={onReuseScramble}><HomeIcon name="Restart" /></button></div>}
    <SolveDetailActions onMove={onMove} solve={solve} onUpdate={onUpdate} onDelete={onDelete} onError={setError} onReconstruction={() => setShowReconstruction(true)} />
    {(solve.manual || !(Array.isArray(solve.moves) ? solve.moves.length : String(solve.moves || '').trim())) && <p className="data-unavailable">Move data unavailable for this solve.</p>}
    {solve.timingApproximate && <p className="data-unavailable">Some recovered moves have approximate timing; stage statistics may be less precise.</p>}
    {caseInfo && <Modal title="Case analysis" onClose={() => setCaseInfo(null)}><Suspense fallback={<p>Loading case…</p>}><BreakdownCase {...caseInfo} solves={solves} texture={texture} onUpdateSolve={onUpdateSolve} /></Suspense></Modal>}
    {error && <Notice role="alert" key={error}>{error}</Notice>}
    {showReconstruction && <Modal title="Reconstruction" className="reconstruction-window" onClose={() => setShowReconstruction(false)}><Suspense fallback={<p>Loading reconstruction…</p>}><Reconstruction initialStage={showReconstruction === true ? undefined : showReconstruction} solve={solve} texture={texture} onUpdate={onUpdate} /></Suspense></Modal>}
  </section>;
}
