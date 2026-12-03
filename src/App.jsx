import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useSolves } from './hooks/useSolves.js';
import { formatSolveTime } from './domain/statistics.js';
import { exportSolves, importSolves } from './domain/csv.js';
import { useGanTimer } from './hooks/useGanTimer.js';
import Cube2D from './components/Cube2D.jsx';

const Statistics = lazy(() => import('./components/Statistics.jsx'));
const Algorithms = lazy(() => import('./components/Algorithms.jsx'));
const SolveDetail = lazy(() => import('./components/SolveDetail.jsx'));
const Cube3D = lazy(() => import('./components/Cube3D.jsx'));

export default function App() {
  const { solves, error, reload, append, add, update, remove } = useSolves();
  const timer = useGanTimer(add);
  const [cubeView, setCubeView] = useState('2D');
  const [showStatistics, setShowStatistics] = useState(false);
  const [showAlgorithms, setShowAlgorithms] = useState(false);
  const closeAlgorithms = useCallback(() => setShowAlgorithms(false), []);
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('gan_react_theme') || 'light'; } catch { return 'light'; }
  });
  const [selectedId, setSelectedId] = useState(null);
  const selectedSolve = solves.find(solve => solve.id === selectedId);
  const [message, setMessage] = useState('');

  async function handleImport(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const imported = importSolves(await file.text(), solves.map(s => s.id));
      append(imported);
      setMessage(`Imported ${imported.length} solves.`);
    } catch (err) {
      setMessage(err.message || 'Could not import the file.');
    } finally { event.target.value = ''; }
  }

  function handleExport() {
    const url = URL.createObjectURL(new Blob([exportSolves(solves)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `gan_solves_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('gan_react_theme', theme); } catch { /* The selected theme still works for this session. */ }
  }, [theme]);
  useEffect(() => {
    if (!showStatistics) return;
    function onBack(event) {
      if (event.state?.screen !== 'statistics') { setShowStatistics(false); setShowAlgorithms(false); }
    }
    window.addEventListener('popstate', onBack);
    function onKey(event) { if (event.key === 'Escape') history.back(); }
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('popstate', onBack); window.removeEventListener('keydown', onKey); };
  }, [showStatistics]);
  function openStatistics() {
    history.pushState({ screen: 'statistics' }, '');
    setShowStatistics(true);
  }
  return (
    <main className="app">
      <header><h1>GAN Smart Timer</h1><button onClick={timer.status === 'connected' ? timer.disconnect : timer.connect} disabled={timer.status === 'connecting'}>{timer.status === 'connected' ? 'Disconnect' : timer.status === 'connecting' ? 'Connecting…' : 'Connect cube'}</button><span>Battery: {timer.battery == null ? '—' : `${timer.battery}%`}</span></header>
      <p className="notice">Bluetooth connection and timing have not yet been verified with a physical cube.</p>
      {timer.message && <p role="alert" className="notice">{timer.message}</p>}
      <section className="card timer-panel">
        <div className={`scramble ${timer.scrambleProgress?.wrong ? 'scramble-wrong' : ''}`}>
          {timer.phase === 'armed' ? 'Scramble OK' : timer.scrambleProgress?.tokens?.length ? <>
            {timer.scrambleProgress.undo.length > 0 && <div className="scramble-undo">Undo: {timer.scrambleProgress.undo.join(' ')}</div>}
            {timer.scrambleProgress.tokens.map(({ token, status }, index) => <span className={`scramble-${status}`} key={index}>{token} </span>)}
          </> : timer.scramble || 'Generating…'}
        </div>
        <div className="timer-controls"><button onClick={timer.previousScramble} aria-label="Previous scramble">←</button><button onClick={timer.reset}>Reset</button><button onClick={timer.nextScramble} aria-label="Next scramble">→</button><select value={cubeView} onChange={event => setCubeView(event.target.value)} aria-label="Cube view"><option>2D</option><option>3D</option><option>Off</option></select></div>
        {cubeView === '2D' && <Cube2D facelets={timer.facelets} />}
        {cubeView === '3D' && <Suspense fallback={<p>Loading view…</p>}><Cube3D facelets={timer.facelets} /></Suspense>}
        <div className={`timer-display ${timer.phase}`}>{(timer.elapsed / 1000).toFixed(2)}</div>
        <p>{timer.phase === 'scrambling' ? 'Follow the scramble' : timer.phase === 'armed' ? 'Ready — start solving' : timer.phase === 'running' ? 'Solving…' : 'Ready'}</p>
        {timer.phase === 'running' && <button onClick={timer.markDnf}>DNF</button>}
      </section>
      {error && <p role="alert" className="error">{error}</p>}
      <section className="card">
        <div className="section-heading"><h2>Recent solves</h2><button onClick={reload}>Refresh</button></div>
        {solves.length === 0 ? <p>No solves yet.</p> : (
          <ul className="solves">{solves.slice(0, 100).map((solve, index) => (
            <li key={`${solve.id ?? 'solve'}-${index}`}><button className="solve-button" onClick={() => setSelectedId(solve.id)}><span>#{solves.length - index}</span>
              <strong>{formatSolveTime(solve)}</strong><span>{solve.count ?? 0} moves</span><span>{solve.tps ?? 0} TPS</span></button></li>
          ))}</ul>
        )}
      </section>
      {selectedSolve && <Suspense fallback={<p>Loading solve…</p>}><SolveDetail solve={selectedSolve} onClose={() => setSelectedId(null)} onUpdate={change => update(selectedId, change)} onDelete={() => { remove(selectedId); setSelectedId(null); }} onReuseScramble={() => { timer.reuseScramble(selectedSolve.scramble); setSelectedId(null); }} /></Suspense>}
      <button className="primary-action" onClick={openStatistics}>Statistics</button>
      {showStatistics && <div className="stats-overlay" role="dialog" aria-modal="true" aria-label="Statistics">
        <div className="stats-window">
          <div className="section-heading"><h2>Statistics</h2><button onClick={() => history.back()} aria-label="Close statistics">✕</button></div>
          {message && <p role="status">{message}</p>}
          {showAlgorithms ? <Suspense fallback={<p>Loading algorithms…</p>}><Algorithms solves={solves} onClose={closeAlgorithms} /></Suspense> : <>
            <Suspense fallback={<p>Loading statistics…</p>}><Statistics solves={solves} /></Suspense>
            <button onClick={() => { history.pushState({ screen: 'statistics', algorithms: {} }, ''); setShowAlgorithms(true); }}>Algorithms</button>
            <div className="csv-actions"><label className="file-button">Import CSV<input type="file" accept=".csv,text/csv" onChange={handleImport} /></label><button onClick={handleExport} disabled={!solves.length}>Export CSV</button></div>
            <label className="theme-setting">Page color <select value={theme} onChange={event => setTheme(event.target.value)}><option value="light">Light</option><option value="dark">Dark</option><option value="blue">Blue</option><option value="purple">Purple</option><option value="green">Green</option></select></label>
          </>}
        </div>
      </div>}
    </main>
  );
}
