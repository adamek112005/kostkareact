import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSolves } from './hooks/useSolves.js';
import { useLocalIdentity } from './hooks/useLocalIdentity.js';
import { formatSolveTime } from './domain/statistics.js';
import { getSummarySelections, withPendingSolve } from './domain/summarySelections.js';
import { getSolveStages } from './domain/solveStages.js';
import { importSolves } from './domain/csv.js';
import { parseCsTimer, parseCsTimerCsv, parseTwistyTimer } from './domain/foreignSolves.js';
import { exportBackup, parseBackup, planBackupImport } from './domain/backup.js';
import { useGanTimer } from './hooks/useGanTimer.js';
import Cube2D from './components/Cube2D.jsx';
import Modal from './components/Modal.jsx';
import Notice from './components/Notice.jsx';
import { scrambleState } from './domain/scramble.js';
import { SOLVED_FACELETS } from './domain/cubeEngine.js';
import SolveStageChart from './components/SolveStageChart.jsx';
import TimerMetrics from './components/TimerMetrics.jsx';
import ScrambleDisplay from './components/ScrambleDisplay.jsx';
import CubePicker from './components/CubePicker.jsx';
import CubeInactivityDialog from './components/CubeInactivityDialog.jsx';
import CubeDiagnostics from './components/CubeDiagnostics.jsx';
import AccountPanel from './components/AccountPanel.jsx';
import { useManualTimerInput } from './hooks/useManualTimerInput.js';
import { useScreenWakeLock } from './hooks/useScreenWakeLock.js';
import { useCubeInactivity } from './hooks/useCubeInactivity.js';
import { useCubertReaction } from './hooks/useCubertReaction.js';
import { cubeMood } from './domain/cubertReactions.js';
import { usePersonalization } from './hooks/usePersonalization.js';
import { useInspection } from './hooks/useInspection.js';
import { useAppUpdates } from './hooks/useAppUpdates.js';
import { useFirstConnectedCubeView } from './hooks/useFirstConnectedCubeView.js';
import Personalization from './components/Personalization.jsx';
import GeneralSettings from './components/GeneralSettings.jsx';
import MainMenu, { SlidersIcon } from './components/MainMenu.jsx';
import { Capacitor } from '@capacitor/core';
import { readSavedCubes } from './services/cubeRegistry.js';
import { saveTextFile } from './services/diagnosticFile.js';

const Statistics = lazy(() => import('./components/Statistics.jsx'));
const Algorithms = lazy(() => import('./components/Algorithms.jsx'));
const SolveDetail = lazy(() => import('./components/SolveDetail.jsx'));
const SolveList = lazy(() => import('./components/SolveList.jsx'));
const Cube3D = lazy(() => import('./components/Cube3D.jsx'));

// Keep display ticks local. Bluetooth processing, lists and the 3D view
// should not need a React render for each hundredth of a second.
function RunningTime({ startedAt }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    let frame;
    const tick = () => {
      setNow(performance.now());
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (Math.max(0, now - startedAt) / 1000).toFixed(2);
}

export default function App() {
  const auth = useLocalIdentity();
  const solvesState = useSolves(auth);
  const timer = useGanTimer(solvesState.add);
  const [showLaunch, setShowLaunch] = useState(true);
  const closeLaunch = useCallback(() => setShowLaunch(false), []);
  useScreenWakeLock(timer.status === 'connected');
  if (showLaunch) {
    return <LaunchScreen ready={!auth.loading && !solvesState.loading && Boolean(timer.scramble)} onComplete={closeLaunch} />;
  }
  return <AppView timer={timer} solvesState={solvesState} auth={auth} />;
}

export function AppView({ timer, solvesState, auth }) {
  const { solves, error, reload, importBackup, update, remove, removeAll } = solvesState;
  const personalization = usePersonalization(auth);
  const profile = personalization.profile;
  const [cubeView, setCubeView] = useState(() => {
    try { const saved = localStorage.getItem('cube_simulation_view'); return ['Off', '2D', '3D'].includes(saved) ? saved : 'Off'; } catch { return 'Off'; }
  });
  const [showStatistics, setShowStatistics] = useState(false);
  const [showAlgorithms, setShowAlgorithms] = useState(false);
  const [algorithmInitialSet, setAlgorithmInitialSet] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showMainMenu, setShowMainMenu] = useState(false);
  const [showPersonalization, setShowPersonalization] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [backupPreview, setBackupPreview] = useState(null);
  const [importInfo, setImportInfo] = useState(null);
  const [skipBackupDuplicates, setSkipBackupDuplicates] = useState(true);
  const [showDeleteAll, setShowDeleteAll] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [deleteAllError, setDeleteAllError] = useState('');
  const [showCubePicker, setShowCubePicker] = useState(false);
  const closeCubePicker = useCallback(() => setShowCubePicker(false), []);
  const [showDisconnect, setShowDisconnect] = useState(false);
  const closeDisconnect = useCallback(() => setShowDisconnect(false), []);
  const [showSolves, setShowSolves] = useState(false);
  const [solveSort, setSolveSort] = useState('index');
  const [solveDirection, setSolveDirection] = useState('desc');
  const [solvePage, setSolvePage] = useState(0);
  const [includeDnf, setIncludeDnf] = useState(true);
  const [summaryKind, setSummaryKind] = useState(null);
  const closeSummary = useCallback(() => setSummaryKind(null), []);
  const closeSolves = useCallback(() => setShowSolves(false), []);
  const closeSolveDetail = useCallback(() => setSelectedId(null), []);
  const closeSettings = useCallback(() => setShowSettings(false), []);
  const closePersonalization = useCallback(() => { if (personalization.saving) return; personalization.cancel(); setShowPersonalization(false); }, [personalization.saving, personalization.cancel]);
  const closeMainMenu = useCallback(() => setShowMainMenu(false), []);
  const closeAlgorithms = useCallback(() => setShowAlgorithms(false), []);
  const [cubeTexture, setCubeTexture] = useState(() => {
    try { const saved = localStorage.getItem('gan_cube_texture'); return saved === 'cartoon' ? 'cubert' : ['cubert', 'classic', 'glossy', 'carbon'].includes(saved) ? saved : 'cubert'; } catch { return 'cubert'; }
  });
  const [hideTime, setHideTime] = useState(() => { try { return localStorage.getItem('cube_hide_time') === 'true'; } catch { return false; } });
  const [inspectionEnabled, setInspectionEnabled] = useState(() => { try { return localStorage.getItem('cube_inspection_enabled') === 'true'; } catch { return false; } });
  const inspection = useInspection(inspectionEnabled, timer);
  const [showDnf, setShowDnf] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [hasCompletedSolve, setHasCompletedSolve] = useState(false);
  const [hasConnectedCube, setHasConnectedCube] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const displayedSolves = useMemo(() => withPendingSolve(solves, timer.pendingSolve), [solves, timer.pendingSolve]);
  const selectedSolve = selectedId ? displayedSolves.find(solve => solve.id === selectedId) : null;
  const hasPendingSolve = displayedSolves !== solves;
  const summaries = useMemo(() => getSummarySelections(displayedSolves), [displayedSolves]);
  const stageChart = useMemo(() => timer.status === 'connected' ? getSolveStages(displayedSolves[0]) : null, [timer.status, displayedSolves]);
  const [message, setMessage] = useState('');
  const scrambleFacelets = useMemo(() => timer.scramble ? scrambleState(timer.scramble) : SOLVED_FACELETS, [timer.scramble]);
  const running = timer.phase === 'running';
  const appUpdate = useAppUpdates(!running);
  function disconnectInactiveCube(reason = 'inactivity') {
    if (timer.phase === 'running') timer.markDnf();
    timer.disconnect(reason);
  }
  const inactivity = useCubeInactivity(timer.status === 'connected', timer.subscribeMoves, () => disconnectInactiveCube());
  const cubertReaction = useCubertReaction(timer.lastSolve, solves, timer.status, timer.phase);
  const cubertMood = cubeMood({ status: timer.status, phase: timer.phase, wrongScramble: timer.scrambleProgress?.wrong, resting: inactivity.resting, reaction: cubertReaction, wasConnected: hasConnectedCube });
  useEffect(() => {
    if (timer.status === 'connected') setHasConnectedCube(true);
  }, [timer.status]);
  const latestSolve = timer.pendingSolve || timer.lastSolve;
  const showTimerMetrics = !running && !inspection.active && timer.status === 'connected' && latestSolve && !latestSolve.manual;
  const { holding, ready } = useManualTimerInput(timer, solvesState.loading || inactivity.seconds !== null || !!timer.interrupted || !!backupPreview || showDeleteAll || showCubePicker || showDisconnect || showMainMenu || showSettings || showPersonalization || showAccount || showDiagnostics || showStatistics || showSolves || !!summaryKind || !!selectedSolve);

  function openMenuSection(section) {
    setShowMainMenu(false);
    if (section === 'account') { setShowAccount(true); return; }
    if (section === 'personalization') {
      personalization.begin();
      setShowPersonalization(true);
    } else if (section === 'settings') setShowSettings(true);
  }

  function startCubeConnection() {
    if (timer.status === 'connected') { setShowDisconnect(true); return; }
    if (Capacitor.getPlatform() !== 'android') { setShowCubePicker(true); return; }
    const cubes = readSavedCubes();
    if (cubes.length > 1) setShowCubePicker(true);
    else timer.connect(cubes.length === 1 ? { expectedDeviceId: cubes[0].id } : {});
  }

  useFirstConnectedCubeView(timer.status, setCubeView);
  useEffect(() => { if (auth.recovery) setShowAccount(true); }, [auth.recovery]);
  useEffect(() => { if (timer.status !== 'connected') setShowDisconnect(false); }, [timer.status]);
  useEffect(() => { if (running) setHasStarted(true); }, [running]);
  useEffect(() => { if (timer.lastSolve && !timer.lastSolve.dnf) setHasCompletedSolve(true); }, [timer.lastSolve]);

  async function handleImport(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const trimmed = text.replace(/^\uFEFF/, '').trimStart();
      let result;
      if (trimmed.startsWith('{') || /\.json$/i.test(file.name)) {
        let parsed;
        try { parsed = JSON.parse(trimmed); } catch { throw new Error('The JSON file is not valid.'); }
        result = parseCsTimer(parsed) || { solves: parseBackup(trimmed), source: 'Cubert', skipped: 0 };
      } else {
        result = parseTwistyTimer(text) || parseCsTimerCsv(text) || { solves: importSolves(text), source: 'Cubert CSV', skipped: 0 };
      }
      setImportInfo({ source: result.source, skipped: result.skipped });
      setBackupPreview(result.solves);
      setSkipBackupDuplicates(true);
    } catch (err) {
      setMessage(err.message || 'Could not import the file.');
    } finally { event.target.value = ''; }
  }

  async function handleBackupExport() {
    try {
      const saved = await saveTextFile(exportBackup(solves), { fileName: `cubert_solves_${new Date().toISOString().slice(0, 10)}.json`, mimeType: 'application/json' });
      if (saved) setMessage('Solves export ready.');
    } catch { setMessage('Could not export solves. Please try again.'); }
  }
  async function confirmBackupImport() {
    try {
      const result = await importBackup(backupPreview, skipBackupDuplicates);
      setBackupPreview(null);
      setMessage(`Imported ${result.imported.length} solves. ${result.duplicates} possible duplicates detected${skipBackupDuplicates ? ' and skipped' : ''}.`);
    } catch (err) { setMessage(err.message || 'Could not save the backup. Nothing was imported.'); setBackupPreview(null); }
  }
  async function confirmDeleteAll() {
    if (deletingAll || ['running', 'settling', 'saving'].includes(timer.phase)) return;
    setDeletingAll(true);
    setDeleteAllError('');
    try {
      await removeAll();
      setSelectedId(null);
      setSummaryKind(null);
      setShowDeleteAll(false);
      setMessage('All solves were deleted.');
    } catch { setDeleteAllError('Could not delete the solves. Please try again.'); }
    finally { setDeletingAll(false); }
  }
  useEffect(() => { try { localStorage.setItem('gan_cube_texture', cubeTexture); } catch { /* Keep the choice for this session. */ } }, [cubeTexture]);
  useEffect(() => { try { localStorage.setItem('cube_simulation_view', cubeView); } catch { /* Keep the choice for this session. */ } }, [cubeView]);
  useEffect(() => { try { localStorage.setItem('cube_inspection_enabled', String(inspectionEnabled)); } catch { /* Keep the choice for this session. */ } }, [inspectionEnabled]);
  useEffect(() => { try { localStorage.setItem('cube_hide_time', String(hideTime)); } catch { /* Keep the choice for this session. */ } }, [hideTime]);
  useEffect(() => {
    setShowDnf(false);
    if (!running || timer.status !== 'connected' || !Number.isFinite(timer.lastMoveAt)) return;
    const delay = Math.max(0, 1500 - (performance.now() - timer.lastMoveAt));
    const timeout = setTimeout(() => setShowDnf(true), delay);
    return () => clearTimeout(timeout);
  }, [running, timer.status, timer.lastMoveAt]);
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
    <main className={`app${running ? ' is-solving' : ''}`}>
      <header className="app-header"><div className="connection-controls"><button onClick={startCubeConnection} disabled={timer.status === 'connecting'} title={timer.status === 'connected' ? 'Connection options' : 'Connect'}>{timer.status === 'connected' ? 'Connected' : timer.status === 'connecting' ? 'Connecting…' : 'Connect'}</button>{timer.status === 'connected' && <span className="battery" aria-label={`Battery ${timer.battery == null ? 'unknown' : `${timer.battery}%`}`}><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="7" width="17" height="10" rx="2"/><path d="M22 10v4"/><rect x="5" y="9" width={timer.battery == null ? 0 : 13 * Math.max(0, Math.min(100, timer.battery)) / 100} height="6" fill="currentColor" stroke="none"/></svg>{timer.battery == null ? '—' : `${timer.battery}%`}</span>}</div><button type="button" className="settings-button" aria-label="Open menu" title="Menu" onClick={() => setShowMainMenu(true)}><SlidersIcon className="main-menu-trigger-icon" /></button></header>
      {!running && appUpdate && <Notice key={`app-update-${appUpdate.versionCode}`}>Cubert {appUpdate.versionName} is available. <a href={appUpdate.apkUrl} rel="noopener noreferrer">Download update</a></Notice>}
      {timer.message && <Notice role="alert" key={timer.message}>{timer.message}</Notice>}
      <section className={`timer-panel${timer.status === 'disconnected' ? ' manual-timer' : ''}`}>
        <div className="timer-controls solve-hidden"><button onClick={() => { inspection.reset(); timer.previousScramble(); }} disabled={timer.phase === 'settling' || timer.phase === 'saving'} aria-label="Previous scramble">←</button><button onClick={() => { inspection.reset(); timer.reset(); }} disabled={timer.phase === 'settling' || timer.phase === 'saving'} aria-label="Reset cube state to solved" title="Solve the physical cube first, then reset its tracked position">Reset cube</button><button onClick={() => { inspection.reset(); timer.nextScramble(); }} disabled={timer.phase === 'settling' || timer.phase === 'saving'} aria-label="Next scramble">→</button></div>
        <ScrambleDisplay key={timer.scramble} scramble={timer.scramble} progress={timer.scrambleProgress} phase={timer.phase} readyToSolve={timer.readyToSolve} bubble={cubeView === '3D' && cubeTexture === 'cubert'} />
        {cubeView === 'Off' && <div aria-label={running && !timer.manual ? 'Cube state' : 'Scramble target'}><Cube2D facelets={running && !timer.manual ? timer.facelets : scrambleFacelets} /></div>}
        {cubeView === '2D' && <Cube2D facelets={timer.facelets} />}
        {cubeView === '3D' && <Suspense fallback={<p>Loading view…</p>}><Cube3D facelets={timer.facelets} subscribeMoves={timer.subscribeMoves} texture={cubeTexture} mood={cubertMood} /></Suspense>}
        <div className={`timer-result${showTimerMetrics ? ' has-metrics' : ''}`}>
          <div className={`timer-display ${timer.phase}`} aria-label={inspection.active ? 'Inspection time remaining' : running && hideTime ? 'Time hidden' : undefined}>
            {inspection.active ? (inspection.remaining / 1000).toFixed(2)
              : running && hideTime ? '\u00a0'
              : running && Number.isFinite(timer.startedAt) ? <RunningTime startedAt={timer.startedAt} />
              : !running && latestSolve?.plus2 && !latestSolve.dnf ? formatSolveTime(latestSolve)
              : (timer.elapsed / 1000).toFixed(2)}
          </div>
          {showTimerMetrics && <TimerMetrics solve={latestSolve} />}
          {showTimerMetrics && Array.isArray(latestSolve.moves) && latestSolve.moves.length > 0 && Number.isFinite(latestSolve.count) && <div className="timer-moves">{latestSolve.count} moves</div>}
        </div>
        {inspection.active && <p className="manual-hint" role="status">{inspection.remaining > 0 ? 'Inspection' : 'Inspection ended — start solving'}</p>}
        {inspectionEnabled && timer.status === 'disconnected' && !running && !inspection.active && !timer.generating && ['idle', 'scrambling'].includes(timer.phase) && timer.scramble && <button type="button" onClick={inspection.start}>Start inspection</button>}
        {timer.status === 'connected' && !running && !['armed', 'correcting', 'postsolve-correcting', 'settling', 'saving'].includes(timer.phase) && (timer.phase !== 'scrambling' ? <p>Ready</p> : !hasCompletedSolve && (!timer.lastSolve || timer.lastSolve.dnf) && <p>Follow the scramble</p>)}
        {!hasStarted && !running && !inspection.active && timer.status !== 'connected' && <p className="manual-hint">Connect cube or hold to start</p>}
        {timer.status === 'disconnected' && !running && holding && <p className="manual-hint">{ready ? 'Release to start' : 'Keep holding…'}</p>}
        {holding && <div className={`manual-progress${ready ? ' is-ready' : ''}`} aria-label="Hold to start"><span /></div>}
        {running && (timer.status === 'disconnected' || showDnf) && <button onClick={timer.markDnf}>DNF</button>}
      </section>
      {error && <Notice role="alert" key={error}>{error}</Notice>}
      {auth.error && <Notice role="alert" key={auth.error}>Account error: {auth.error}</Notice>}
      {auth.user && solvesState.syncStatus === 'error' && <Notice role="alert">Transfers are unavailable. Results remain on this device. <button onClick={() => { void reload().catch(() => {}); }}>Retry</button></Notice>}
      {showCubePicker && <CubePicker onClose={closeCubePicker} onConnect={id => { setShowCubePicker(false); timer.connect(id ? { expectedDeviceId: id } : {}); }} />}
      {showDisconnect && timer.status === 'connected' && <Modal title="Disconnect cube?" onClose={closeDisconnect} className="disconnect-window"><p>Do you want to disconnect the cube?</p><div className="disconnect-actions"><button onClick={closeDisconnect}>Cancel</button><button className="disconnect-confirm" onClick={() => { closeDisconnect(); timer.disconnect(); }}>Disconnect</button></div></Modal>}
      <section className={`solve-overview${stageChart ? ' has-chart' : ''}`} aria-label="Solve summary">
        <div className="solve-overview-side">{profile.tiles.order.slice(0, 2).filter(kind => profile.tiles.visible.includes(kind)).map(kind => <button key={kind} className="solve-overview-tile" style={profile.tiles.colors[kind] ? { '--individual-tile-bg': profile.tiles.colors[kind] } : undefined} aria-label={`${kind}: ${summaries[kind].value}`} onClick={() => kind === 'Best' && summaries.Best.items.length ? setSelectedId(summaries.Best.items[0].solve.id) : setSummaryKind(kind)}>{profile.tiles.showName && <span>{kind}</span>}{profile.tiles.showValue && <strong>{summaries[kind].value}</strong>}</button>)}</div>
        {stageChart && <SolveStageChart solve={displayedSolves[0]} chartData={stageChart} onOpen={() => setSelectedId(displayedSolves[0]?.id)} />}
        <div className="solve-overview-side">{profile.tiles.order.slice(2).filter(kind => profile.tiles.visible.includes(kind)).map(kind => <button key={kind} className="solve-overview-tile" style={profile.tiles.colors[kind] ? { '--individual-tile-bg': profile.tiles.colors[kind] } : undefined} aria-label={`${kind}: ${summaries[kind].value}`} onClick={() => kind === 'Best' && summaries.Best.items.length ? setSelectedId(summaries.Best.items[0].solve.id) : setSummaryKind(kind)}>{profile.tiles.showName && <span>{kind}</span>}{profile.tiles.showValue && <strong>{summaries[kind].value}</strong>}</button>)}</div>
      </section>
      <section className="recent-solves">
        <div className="section-heading"><h2>Recent solves</h2><button onClick={() => setShowSolves(true)}>Show more</button></div>
        {displayedSolves.length === 0 ? <p>No solves yet.</p> : (
          <ul className="recent-solves-grid">{displayedSolves.slice(0, 5).map((solve, index) => (
            <li key={`${solve.id ?? 'solve'}-${index}`}><button className="recent-solve-card" onClick={() => setSelectedId(solve.id)}>
              <span className="recent-solve-top">#{displayedSolves.length - index}{hasPendingSolve && index === 0 ? ' · Saving…' : ''}</span>
              <strong className="recent-solve-time">{formatSolveTime(solve)}</strong>
              <span className="recent-solve-meta">{profile.tiles.showMoves && <span>{solve.manual ? '—' : solve.count ?? 0} moves</span>}{profile.tiles.showTps && <span>{solve.manual ? '—' : solve.tps ?? 0} TPS</span>}</span>
            </button></li>
          ))}</ul>
        )}
      </section>
      {showSolves && !selectedSolve && <Modal title="All solves" className="solve-list-window" onClose={closeSolves}><Suspense fallback={<p>Loading solves…</p>}><SolveList solves={solves} onSelect={setSelectedId} sortBy={solveSort} setSortBy={setSolveSort} direction={solveDirection} setDirection={setSolveDirection} page={solvePage} setPage={setSolvePage} includeDnf={includeDnf} setIncludeDnf={setIncludeDnf} /></Suspense></Modal>}
      {summaryKind && !selectedSolve && <Modal title={`${summaryKind} · ${summaries[summaryKind].value}`} onClose={closeSummary}>
        {summaries[summaryKind].needed > 0 && <p>Need {summaries[summaryKind].needed} more {summaries[summaryKind].needed === 1 ? 'solve' : 'solves'} to calculate {summaryKind}.</p>}
        {summaries[summaryKind].items.length ? <ul className="summary-solves">{summaries[summaryKind].items.map(({ solve, index, excluded }) => <li key={`${solve.id ?? 'solve'}-${index}`}><button className="summary-solve" onClick={() => setSelectedId(solve.id)}><span>#{displayedSolves.length - index}</span><strong>{formatSolveTime(solve)}</strong><span>{excluded ? 'Excluded' : summaryKind === 'Best' ? 'Best' : summaries[summaryKind].needed ? 'Pending' : 'Included'}</span></button></li>)}</ul> : <p>No valid solves yet.</p>}
        {summaryKind !== 'Best' && !summaries[summaryKind].needed && <p className="summary-explanation">Fastest and slowest results are excluded from the average.</p>}
      </Modal>}
      {selectedSolve && <Modal title="Solve analysis" onClose={closeSolveDetail} showHeader={false} className="solve-analysis-window"><Suspense fallback={<p>Loading solve…</p>}><SolveDetail solve={selectedSolve} texture={cubeTexture} onClose={closeSolveDetail} onUpdate={async change => { await timer.waitForSave(selectedId); return update(selectedId, change); }} onDelete={async () => { await timer.waitForSave(selectedId); await remove(selectedId); setSelectedId(null); }} onReuseScramble={async () => { try { await timer.waitForSave(selectedId); timer.reuseScramble(selectedSolve.scramble); setSelectedId(null); setShowSolves(false); setSummaryKind(null); } catch { /* The interrupted-save dialog explains the failure. */ } }} /></Suspense></Modal>}
      <button className="primary-action" onClick={openStatistics}>Statistics</button>
      {showStatistics && <div className="stats-overlay" role="dialog" aria-modal="true" aria-label="Statistics">
        <div className="stats-window">
          <div className="section-heading"><h2>Statistics</h2><button onClick={() => history.back()} aria-label="Close statistics">✕</button></div>
          {message && <Notice key={message}>{message}</Notice>}
          {showAlgorithms ? <Suspense fallback={<p>Loading algorithms…</p>}><Algorithms solves={solves} onClose={closeAlgorithms} initialSet={algorithmInitialSet} texture={cubeTexture} onUpdateSolve={update} /></Suspense> : <>
            <Suspense fallback={<p>Loading statistics…</p>}><Statistics solves={solves} onOpenSet={name => { history.pushState({ screen: 'statistics', algorithms: { set: name } }, ''); setAlgorithmInitialSet(name); setShowAlgorithms(true); }} /></Suspense>
            <div className="csv-actions"><label className="file-button">Import solves<input type="file" accept=".json,.csv,.txt,application/json,text/csv,text/plain" onChange={handleImport} /></label><button onClick={handleBackupExport} disabled={!solves.length}>Export solves</button><button className="disconnect-confirm" disabled={!solves.length || solvesState.loading || ['running', 'settling', 'saving'].includes(timer.phase)} onClick={() => { setDeleteAllError(''); setShowDeleteAll(true); }}>Delete all solves</button></div>
          </>}
        </div>
      </div>}
      {showMainMenu && <Modal title="Menu" onClose={closeMainMenu} className="main-menu-modal"><MainMenu onSelect={openMenuSection} /></Modal>}
      {showSettings && <Modal title="Settings" onClose={closeSettings} className="settings-modal"><GeneralSettings cubeView={cubeView} setCubeView={setCubeView} cubeTexture={cubeTexture} setCubeTexture={setCubeTexture} hideTime={hideTime} setHideTime={setHideTime} inspectionEnabled={inspectionEnabled} setInspectionEnabled={setInspectionEnabled} onManageCubes={() => { closeSettings(); setShowCubePicker(true); }} onDiagnostics={() => { closeSettings(); setShowDiagnostics(true); }} /></Modal>}
      {showPersonalization && <Modal title="Personalization" onClose={closePersonalization} className="settings-modal"><Personalization model={personalization} onClose={closePersonalization} /></Modal>}
      {showAccount && <Modal title="Account & sync" onClose={() => setShowAccount(false)}><AccountPanel auth={auth} syncStatus={solvesState.syncStatus} onSync={reload} onGuest={() => setShowAccount(false)} devices={solvesState.devices} outgoingTransfers={solvesState.outgoingTransfers} transferMessage={solvesState.transferMessage} transferWarnings={solvesState.transferWarnings} onSend={solvesState.sendTransfer} onCancelTransfer={solvesState.cancelTransfer} onClearWarnings={solvesState.clearTransferWarnings} /></Modal>}
      {showDiagnostics && <Modal title="Connection diagnostics" onClose={() => setShowDiagnostics(false)}><CubeDiagnostics getDiagnostics={timer.getDiagnostics} clearDiagnostics={timer.clearDiagnostics} /></Modal>}
      {backupPreview && <Modal title="Import solves" onClose={() => setBackupPreview(null)}><p>Source: <strong>{importInfo?.source}</strong></p><p>Results in file: <strong>{backupPreview.length}</strong></p>{importInfo?.skipped > 0 && <p>Skipped unsupported puzzle results: <strong>{importInfo.skipped}</strong></p>}<p>Possible duplicates: <strong>{planBackupImport(backupPreview, solves).duplicates}</strong></p><p>Duplicates are identified using solve time, scramble, moves and penalties. Similar results may be different attempts.</p><label className="backup-choice"><input type="checkbox" checked={skipBackupDuplicates} onChange={event => setSkipBackupDuplicates(event.target.checked)} /> Skip possible duplicates</label><div className="csv-actions"><button onClick={() => setBackupPreview(null)}>Cancel</button><button onClick={confirmBackupImport}>Import results</button></div></Modal>}
      {showDeleteAll && <Modal title="Delete all solves?" className="disconnect-window" onClose={() => { if (!deletingAll) setShowDeleteAll(false); }}><p>Permanently delete all {solves.length} solves in this history? This cannot be undone.</p><p>Export solves first if you want to keep a copy.</p>{deleteAllError && <p role="alert" className="error">{deleteAllError}</p>}<div className="disconnect-actions"><button disabled={deletingAll} onClick={() => setShowDeleteAll(false)}>Cancel</button><button className="disconnect-confirm" disabled={deletingAll || ['running', 'settling', 'saving'].includes(timer.phase)} onClick={confirmDeleteAll}>{deletingAll ? 'Deleting…' : 'Delete all solves'}</button></div></Modal>}
      {timer.interrupted && <Modal title="Solve interrupted" onClose={() => {}} showHeader={false}><h2>Solve interrupted</h2><p>{timer.interrupted}</p><p>Save this attempt as DNF or discard it. Solve the cube and press Reset before using it again.</p><div className="csv-actions"><button onClick={() => timer.resolveInterrupted(true)}>Save DNF</button><button onClick={() => timer.resolveInterrupted(false)}>Discard attempt</button></div></Modal>}
      {inactivity.seconds !== null && <CubeInactivityDialog seconds={inactivity.seconds} onConfirm={inactivity.confirm} onDisconnect={() => disconnectInactiveCube('user')} running={running} />}
    </main>
  );
}
import LaunchScreen from './components/LaunchScreen.jsx';
