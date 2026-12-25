import { useState } from 'react';
import { saveTextFile } from '../services/diagnosticFile.js';
import { exportBackup } from '../domain/backup.js';
import Modal from './Modal.jsx';

async function download(rows, sessions, name, recovery) {
  const data = exportBackup(rows, undefined, sessions);
  const text = recovery ? JSON.stringify({ ...JSON.parse(data), recovery }) : data;
  return saveTextFile(text, { fileName: 'cubert_' + name + '_' + Date.now() + '.json', mimeType: 'application/json' });
}

export function HistoryRescue({ state, sessions }) {
  const [status, setStatus] = useState('');
  const [working, setWorking] = useState(false);
  const { recovery, rescueRows } = state;
  async function run(action) {
    setWorking(true);
    try { await action(); } catch (e) { setStatus(e.message || 'Recovery failed. Keep the original data.'); }
    finally { setWorking(false); }
  }
  return <section className="card" role="alert">
    <strong>History recovery · Read only</strong>
    <p>{rescueRows.length} readable · {new Set([...recovery.missing, ...recovery.damaged]).size} unavailable</p>
    <p>Export the readable results first. Select that file to verify it and rebuild the index. Unreadable records will be kept separately.</p>
    <div className="csv-actions">
      <button disabled={working} onClick={() => run(async () => {
        if (await download(rescueRows, sessions, 'recovery', recovery)) setStatus('Recovery file saved.');
      })}>Export recovery copy</button>
      {rescueRows.length > 0 && <label className="file-button">Verify &amp; repair<input type="file" accept=".json" disabled={working}
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void run(async () => state.repair(await file.text()));
        }}/></label>}
    </div>
    {status && <p role="status">{status}</p>}
  </section>;
}

export function UnsavedSolve({ timer, solve, sessions }) {
  const [status, setStatus] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { if (await download([solve], sessions, 'unsaved')) setStatus('Recovery file saved.'); }
    catch { setStatus('Export failed. Your result is still here.'); }
    finally { setBusy(false); }
  }
  return <Modal title="Unsaved result" onClose={() => {}} showHeader={false}>
    <h2>Unsaved result</h2><p>{timer.interrupted}</p>
    <p>{solve.ms} ms · {solve.dnf ? 'DNF' : solve.plus2 ? '+2' : 'No penalty'}</p>
    {status && <p role="status">{status}</p>}
    <div className="csv-actions">
      <button disabled={busy} onClick={() => void timer.retrySave().catch(() => {})}>Retry save</button>
      <button disabled={busy} onClick={save}>Export result</button>
      <button disabled={busy} onClick={() => confirm ? timer.resolveInterrupted(false) : setConfirm(true)}>
        {confirm ? 'Confirm discard' : 'Discard attempt'}
      </button>
    </div>
  </Modal>;
}
