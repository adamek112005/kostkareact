import { lazy, Suspense, useState } from 'react';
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
  const [selectedId, setSelectedId] = useState(null);
  const selectedSolve = solves.find(solve => solve.id === selectedId);
  const [message, setMessage] = useState('');

  async function handleImport(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const imported = importSolves(await file.text(), solves.map(s => s.id));
      append(imported);
      setMessage(`Zaimportowano ${imported.length} wyników.`);
    } catch (err) {
      setMessage(err.message || 'Nie udało się zaimportować pliku.');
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
  return (
    <main className="app">
      <header><h1>GAN Smart Timer</h1><button onClick={timer.status === 'connected' ? timer.disconnect : timer.connect} disabled={timer.status === 'connecting'}>{timer.status === 'connected' ? 'Rozłącz' : timer.status === 'connecting' ? 'Łączenie…' : 'Połącz kostkę'}</button><span>Bateria: {timer.battery == null ? '—' : `${timer.battery}%`}</span></header>
      <p className="notice">Wersja React jest w trakcie sprawdzania. Połączenie i pomiar czasu nie zostały jeszcze sprawdzone z fizyczną kostką.</p>
      {timer.message && <p role="alert" className="notice">{timer.message}</p>}
      <section className="card timer-panel">
        <div className="scramble">{timer.phase === 'armed' ? 'Scramble OK' : timer.scramble || 'Losowanie…'}</div>
        <div className="timer-controls"><button onClick={timer.previousScramble}>←</button><button onClick={timer.reset}>Reset</button><button onClick={timer.nextScramble}>→</button><select value={cubeView} onChange={event => setCubeView(event.target.value)} aria-label="Widok kostki"><option>2D</option><option>3D</option><option>Off</option></select></div>
        {cubeView === '2D' && <Cube2D facelets={timer.facelets} />}
        {cubeView === '3D' && <Suspense fallback={<p>Ładowanie widoku…</p>}><Cube3D facelets={timer.facelets} /></Suspense>}
        <div className={`timer-display ${timer.phase}`}>{(timer.elapsed / 1000).toFixed(2)}</div>
        <p>{timer.phase === 'scrambling' ? 'Wykonaj scramble' : timer.phase === 'armed' ? 'Gotowy' : timer.phase === 'running' ? 'Układanie…' : 'Gotowy'}</p>
        {timer.phase === 'running' && <button onClick={timer.markDnf}>DNF</button>}
      </section>
      {error && <p role="alert" className="error">{error}</p>}
      {message && <p role="status">{message}</p>}
      <section className="card">
        <div className="section-heading"><h2>Historia</h2><button onClick={reload}>Odśwież</button></div>
        <p>Wyniki zapisane dla bieżącego adresu strony: {solves.length}</p>
        {solves.length === 0 ? <p>Brak zapisanych wyników.</p> : (
          <ul className="solves">{solves.slice(0, 100).map((solve, index) => (
            <li key={`${solve.id ?? 'solve'}-${index}`}><button className="solve-button" onClick={() => setSelectedId(solve.id)}><span>#{solves.length - index}</span>
              <strong>{formatSolveTime(solve)}</strong><span>{solve.count ?? 0} ruchów</span><span>{solve.tps ?? 0} TPS</span></button></li>
          ))}</ul>
        )}
      </section>
      {selectedSolve && <Suspense fallback={<p>Ładowanie szczegółów…</p>}><SolveDetail solve={selectedSolve} onClose={() => setSelectedId(null)} onUpdate={change => update(selectedId, change)} onDelete={() => { remove(selectedId); setSelectedId(null); }} onReuseScramble={() => { timer.reuseScramble(selectedSolve.scramble); setSelectedId(null); }} /></Suspense>}
      <button onClick={() => setShowStatistics(value => !value)}>{showStatistics ? 'Ukryj statystyki' : 'Pokaż statystyki'}</button>
      {showStatistics && <Suspense fallback={<p>Ładowanie statystyk…</p>}><Statistics solves={solves} /></Suspense>}
      <button onClick={() => { if (!showAlgorithms) { history.pushState({ algorithms: {} }, ''); setShowAlgorithms(true); } else history.back(); }}>Algorytmy</button>
      {showAlgorithms && <Suspense fallback={<p>Ładowanie algorytmów…</p>}><Algorithms solves={solves} onClose={() => setShowAlgorithms(false)} /></Suspense>}
      <div className="csv-actions">
        <label className="file-button">Import CSV<input type="file" accept=".csv,text/csv" onChange={handleImport} /></label>
        <button onClick={handleExport} disabled={!solves.length}>Export CSV</button>
      </div>
    </main>
  );
}
