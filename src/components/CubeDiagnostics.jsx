import { useEffect, useState } from 'react';
import { saveDiagnosticFile } from '../services/diagnosticFile.js';
import { copyText } from '../services/nativeUtilities.js';

function measurement(value, unit, ageMs) {
  if (value == null) return '—';
  return value + unit + (ageMs == null ? '' : ` · ${Math.round(ageMs / 1000)}s ago`);
}

import HomeIcon from './HomeIcon.jsx';
export default function CubeDiagnostics({ getDiagnostics, clearDiagnostics }) {
  const [snapshot, setSnapshot] = useState(getDiagnostics);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setSnapshot(getDiagnostics()), 1000);
    return () => clearInterval(timer);
  }, [getDiagnostics]);
  const contents = JSON.stringify(snapshot, null, 2);
  const stats = snapshot.summary;
  async function copy() {
    try { await copyText(contents); setMessage('Diagnostic log copied.'); }
    catch { setMessage('Could not copy the log. Download it instead.'); }
  }
  async function download() {
    setSaving(true);
    setMessage('');
    try {
      const { cancelled, location } = await saveDiagnosticFile(JSON.stringify(getDiagnostics(), null, 2));
      if (cancelled) setMessage('Diagnostic export cancelled.');
      else if (location === 'downloads') setMessage('Diagnostic file saved in Downloads.');
      else setMessage('Diagnostic file saved.');
    } catch {
      setMessage('Could not save the diagnostic file. Please try again or copy the log.');
    } finally { setSaving(false); }
  }
  return <section className="cube-diagnostics">
    {stats && <dl className="diagnostic-totals">
      <div><dt>Protocol</dt><dd>{stats.generation ? `Gen ${stats.generation}` : '—'}</dd></div>
      <div><dt>Last signal (RSSI)</dt><dd>{measurement(snapshot.transport?.rssiDbm ?? stats.lastRssiDbm, ' dBm', snapshot.transport?.rssiAgeMs)}</dd></div>
      <div><dt>Last battery</dt><dd>{measurement(snapshot.transport?.batteryLevel ?? stats.lastBatteryLevel, '%', snapshot.transport?.batteryAgeMs)}</dd></div>
      <div><dt>Moves processed</dt><dd>{stats.processed}</dd></div>
      <div><dt>Recovered moves</dt><dd>{stats.recovered}</dd></div>
      <div><dt>Missing both clocks</dt><dd>{stats.missingBothClocks}</dd></div>
      <div><dt>Gaps resolved / lost</dt><dd>{stats.resolvedGaps} / {stats.unresolvedGaps}</dd></div>
      <div><dt>Rejected packets</dt><dd>{stats.rejectedPackets}</dd></div>
      <div><dt>Peak queue</dt><dd>{stats.maxQueue} moves</dd></div>
      <div><dt>Longest queue delay</dt><dd>{stats.maxQueueDelayMs} ms</dd></div>
      <div><dt>Estimated move times</dt><dd>{stats.estimatedSolveTimes}</dd></div>
      <div><dt>Recovered timestamps</dt><dd>{stats.restoredClocks}</dd></div>
      <div><dt>History write errors</dt><dd>{stats.historyWriteFailures}</dd></div>
      {stats.generation === 1 && <div><dt>Polling errors</dt><dd>{stats.pollFailures}</dd></div>}
      <div><dt>Peak bridge delay</dt><dd>{snapshot.transport?.maxBridgeDelayMs ?? stats.lastBridgeDelayMs ?? 0} ms</dd></div>
      <div><dt>Auto reconnects / failed</dt><dd>{stats.reconnects} / {stats.reconnectFailures}</dd></div>
      <div><dt>Last disconnect</dt><dd>{stats.lastDisconnect || '—'}</dd></div>
      <div><dt>Last GATT status</dt><dd>{stats.lastGattStatus ?? '—'}</dd></div>
      {stats.disconnectRssiDbm != null && <div><dt>Signal before disconnect</dt><dd>{stats.disconnectRssiDbm} dBm · {Math.round(stats.disconnectRssiAgeMs / 1000)}s prior</dd></div>}
      {stats.disconnectBatteryLevel != null && <div><dt>Battery before disconnect</dt><dd>{stats.disconnectBatteryLevel}% · {Math.round(stats.disconnectBatteryAgeMs / 1000)}s prior</dd></div>}
      {stats.lastSignalGapMs != null && <div><dt>Silence before disconnect</dt><dd>{stats.lastSignalGapMs} ms</dd></div>}
    </dl>}
    <p>Records recent connection events, move notation, timing and cube states. MAC addresses and device IDs are not included. The log stays in memory until the page is reloaded.</p>
    <div className="csv-actions"><button onClick={copy} disabled={!snapshot.entries.length}>Copy log</button><button onClick={download} disabled={!snapshot.entries.length || saving}><HomeIcon name="Download" />Download JSON</button><button onClick={() => { clearDiagnostics(); setSnapshot(getDiagnostics()); setMessage('Log cleared.'); }}>Clear</button></div>
    {message && <p role="status">{message}</p>}
    <p>{snapshot.entries.length} events{snapshot.discarded ? ` · ${snapshot.discarded} older events removed` : ''}</p>
    <pre className="cube-diagnostics-log" aria-label="Connection diagnostic events">{snapshot.entries.length ? contents : 'No events recorded yet.'}</pre>
  </section>;
}
