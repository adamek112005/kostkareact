import { useEffect, useState } from 'react';
import { saveDiagnosticFile } from '../services/diagnosticFile.js';
import { copyText } from '../services/nativeUtilities.js';

export default function CubeDiagnostics({ getDiagnostics, clearDiagnostics }) {
  const [snapshot, setSnapshot] = useState(getDiagnostics);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setSnapshot(getDiagnostics()), 1000);
    return () => clearInterval(timer);
  }, [getDiagnostics]);
  const contents = JSON.stringify(snapshot, null, 2);
  async function copy() {
    try { await copyText(contents); setMessage('Diagnostic log copied.'); }
    catch { setMessage('Could not copy the log. Download it instead.'); }
  }
  async function download() {
    setSaving(true);
    setMessage('');
    try {
      const saved = await saveDiagnosticFile(JSON.stringify(getDiagnostics(), null, 2));
      if (saved) setMessage('Diagnostic file saved.');
    } catch {
      setMessage('Could not save the diagnostic file. Please try again or copy the log.');
    } finally { setSaving(false); }
  }
  return <section className="cube-diagnostics">
    <p>Records recent connection events, move notation, timing and cube states. MAC addresses and device IDs are not included. The log stays in memory until the page is reloaded.</p>
    <div className="csv-actions"><button onClick={copy} disabled={!snapshot.entries.length}>Copy log</button><button onClick={download} disabled={!snapshot.entries.length || saving}>Download JSON</button><button onClick={() => { clearDiagnostics(); setSnapshot(getDiagnostics()); setMessage('Log cleared.'); }}>Clear</button></div>
    {message && <p role="status">{message}</p>}
    <p>{snapshot.entries.length} events{snapshot.discarded ? ` · ${snapshot.discarded} older events removed` : ''}</p>
    <pre className="cube-diagnostics-log" aria-label="Connection diagnostic events">{snapshot.entries.length ? contents : 'No events recorded yet.'}</pre>
  </section>;
}
