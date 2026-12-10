import { useEffect, useState } from 'react';

export default function CubeDiagnostics({ getDiagnostics, clearDiagnostics }) {
  const [snapshot, setSnapshot] = useState(getDiagnostics);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const timer = setInterval(() => setSnapshot(getDiagnostics()), 1000);
    return () => clearInterval(timer);
  }, [getDiagnostics]);
  const contents = JSON.stringify(snapshot, null, 2);
  async function copy() {
    try { await navigator.clipboard.writeText(contents); setMessage('Diagnostic log copied.'); }
    catch { setMessage('Could not copy the log. Download it instead.'); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'cube-diagnostics.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="cube-diagnostics">
    <p>Records recent connection events, move notation, timing and cube states. MAC addresses and device IDs are not included. The log stays in memory until the page is reloaded.</p>
    <div className="csv-actions"><button onClick={copy} disabled={!snapshot.entries.length}>Copy log</button><button onClick={download} disabled={!snapshot.entries.length}>Download JSON</button><button onClick={() => { clearDiagnostics(); setSnapshot(getDiagnostics()); setMessage('Log cleared.'); }}>Clear</button></div>
    {message && <p role="status">{message}</p>}
    <p>{snapshot.entries.length} events{snapshot.discarded ? ` · ${snapshot.discarded} older events removed` : ''}</p>
    <pre className="cube-diagnostics-log" aria-label="Connection diagnostic events">{snapshot.entries.length ? contents : 'No events recorded yet.'}</pre>
  </section>;
}
