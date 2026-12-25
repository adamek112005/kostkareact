import { HOME_LABELS } from './domain/homeLayout.js';
import { recentDate, visibleRecentCount } from './domain/recentColumns.js';
import { RecentCountDialog } from './components/RecentColumns.jsx';
import AverageDetails from './components/AverageDetails.jsx';
import RecentRows from './components/RecentRows.jsx';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSolves } from './hooks/useSolves.js';
import { useLocalIdentity } from './hooks/useLocalIdentity.js';
import { formatSolveTime } from './domain/statistics.js';
import { getSummarySelections, withPendingSolve } from './domain/summarySelections.js';
import { getSolveStages } from './domain/solveStages.js';
import { importSolves } from './domain/csv.js';
import { parseCsTimer, parseCsTimerCsv, parseTwistyTimer } from './domain/foreignSolves.js';
import { AlgorithmProvider } from './components/AlgorithmPreferences.jsx';
import { normalizePreferences } from './domain/algorithmPreferences.js';
import { exportBackup, parseBackup, planBackupImport } from './domain/backup.js';
import { useGanTimer } from './hooks/useGanTimer.js';
import Cube2D from './components/Cube2D.jsx';
import Modal from './components/Modal.jsx';
import { useScreenRotation } from './hooks/useScreenRotation.js';
import { useLocalFlag } from './hooks/useLocalFlag.js';
import Notice, { CubeNotice } from './components/Notice.jsx';
import { scrambleState } from './domain/scramble.js';
import { SOLVED_FACELETS } from './domain/cubeEngine.js';
import HomeSummary from './components/HomeSummary.jsx';
import Sessions, { SessionButton } from './components/Sessions.jsx';
import { useSessions } from './hooks/useSessions.js';
import { assign, sessionOf } from './domain/sessions.js';
import HomeIcon from './components/HomeIcon.jsx';
import { useHomeEditor } from './hooks/useHomeEditor.js';
import TimerMetrics from './components/TimerMetrics.jsx';
import ScrambleDisplay from './components/ScrambleDisplay.jsx';
import CustomScramble from './components/CustomScramble.jsx';
import CubePicker from './components/CubePicker.jsx';
import CubeInactivityDialog from './components/CubeInactivityDialog.jsx';
import CubeDiagnostics from './components/CubeDiagnostics.jsx';
import AccountPanel from './components/AccountPanel.jsx';
import { shortcutLabels, confirmationMs } from './domain/cubeShortcuts.js';
import { useCubeShortcuts } from './hooks/useCubeShortcuts.js';
import { useManualTimerInput } from './hooks/useManualTimerInput.js';
import BottomNavigation from './components/BottomNavigation.jsx';
import { useScreenWakeLock } from './hooks/useScreenWakeLock.js';
import { useCubeInactivity } from './hooks/useCubeInactivity.js';
import { useCubertReaction } from './hooks/useCubertReaction.js';
import { cubeMood } from './domain/cubertReactions.js';
import { statisticsAppearance } from './domain/personalization.js';
import { usePersonalization } from './hooks/usePersonalization.js';
import { useInspection } from './hooks/useInspection.js';
import { useAppUpdates } from './hooks/useAppUpdates.js';
import { useFirstConnectedCubeView } from './hooks/useFirstConnectedCubeView.js';
import GeneralSettings from './components/GeneralSettings.jsx';
import MainMenu, { SlidersIcon } from './components/MainMenu.jsx';
import { Capacitor } from '@capacitor/core';
import { readSavedCubes } from './services/cubeRegistry.js';
import { HistoryRescue, UnsavedSolve } from './components/HistoryRescue.jsx';
import { saveTextFile } from './services/diagnosticFile.js';

const Personalization = lazy(() => import('./components/Personalization.jsx'));
const HomeEditor = lazy(() => import('./components/HomeEditor.jsx'));
const Statistics = lazy(() => import('./components/Statistics.jsx'));
const RecordReplay = lazy(() => import('./components/Reconstruction.jsx'));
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
  const sessions = useSessions(auth.user?.id, solvesState.solves, solvesState.moveSolves);
  const solveSession = useRef(sessions.activeId);
  const timer = useGanTimer(solve => solvesState.add(assign(solve,solveSession.current)));
  useEffect(()=>{
    if (!['running','settling','saving','interrupted'].includes(timer.phase)) solveSession.current = sessions.activeId;
  },[timer.phase,sessions.activeId]);
  const [showLaunch, setShowLaunch] = useState(true);
  const [cubertMouthAnimations, setCubertMouthAnimations] = useLocalFlag('cube_cubert_mouth_animations');
  const [cubertFace, setCubertFace] = useLocalFlag('cube_cubert_face');
  const closeLaunch = useCallback(() => setShowLaunch(false), []);
  useScreenWakeLock(timer.status === 'connected');
  if (showLaunch) {
    return <LaunchScreen ready={!auth.loading && !solvesState.loading && Boolean(timer.scramble)}
      onComplete={closeLaunch} cubertFace={cubertFace} cubertMouthAnimations={cubertMouthAnimations} />;
  }
  return <AppView originalSessionId={solveSession.current} sessions={sessions} timer={timer} solvesState={solvesState} auth={auth}
    cubertFace={cubertFace} setCubertFace={setCubertFace}
    cubertMouthAnimations={cubertMouthAnimations} setCubertMouthAnimations={setCubertMouthAnimations} />;
}

export function AppView({ originalSessionId, sessions, timer, solvesState, auth, cubertFace = true, setCubertFace, cubertMouthAnimations, setCubertMouthAnimations }) {
  const [sessionPage,setSessionPage] = useState(null);
  const [customOpen,setCustomOpen] = useState(false);
  const closeCustom = useCallback(() => setCustomOpen(false),[]);
  const closeSessions = useCallback(()=>setSessionPage(null),[]);
  const [filter,setFilter] = useState(null);
  const scope = filter==='all' || sessions.list.some(s=>s.id===filter) ? filter : sessions.activeId;
  const statsSolves = sessions.rows(scope);
  const solves = sessions.rows(sessions.activeId);
  const { solves:allSolves, error, reload, importBackup, update, remove, removeAll } = solvesState;
  const personalization = usePersonalization(auth);
  const profile = personalization.profile;
  const [showRecentCount, setShowRecentCount] = useState(false);
  const closeRecentCount = useCallback(() => setShowRecentCount(false), []);
  async function changeRecentCount(recentCount) {
    closeRecentCount();
    if (recentCount === profile.tiles.recentCount) return;
    const next = { ...profile, tiles: { ...profile.tiles, recentCount } };
    const saved = await personalization.save(false, next);
    if (!saved) setMessage('Could not save or sync the recent solves limit. Please try again.');
  }
  const homeCube = useRef(null);
  const notices = useRef(null);
  const [cubeView, setCubeView] = useState(() => {
    try { const saved = localStorage.getItem('cube_simulation_view'); return ['Off', '2D', '3D'].includes(saved) ? saved : 'Off'; } catch { return 'Off'; }
  });
  const [screen, setScreen] = useState('timer');
  const showStatistics = screen === 'statistics';
  const [recordId, setRecordId] = useState(null);
  const recordSolve = recordId == null ? null : statsSolves.find(solve => solve.id === recordId);
  function openRecord(id) {
    history.pushState({ screen: 'statistics', recordId: id }, '');
    setRecordId(id);
  }
  const closeRecord = useCallback(() => history.back(), []);
  const [showAlgorithms, setShowAlgorithms] = useState(false);
  const [algorithmInitialSet, setAlgorithmInitialSet] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showMainMenu, setShowMainMenu] = useState(false);
  const [showPersonalization, setShowPersonalization] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [backupPreview, setBackupPreview] = useState(null);
  const [importInfo, setImportInfo] = useState(null);
  const incomingRows = useMemo(() => backupPreview?.map(row => assign(row,
    importInfo.target === 'all' ? sessionOf(row) : importInfo.target)), [backupPreview, importInfo?.target]);
  const plan = useMemo(() => incomingRows && planBackupImport(incomingRows, allSolves, true, false, { preserveOccurrences: true }), [incomingRows, allSolves]);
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
  const { cubeTexture } = profile;
  const [hideTime, setHideTime] = useState(() => { try { return localStorage.getItem('cube_hide_time') === 'true'; } catch { return false; } });
  const [hideSimulation, setHideSimulation] = useState(() => {
    try { return localStorage.getItem('cube_hide_simulation') === 'true'; } catch { return false; }
  });
  const [inspectionEnabled, setInspectionEnabled] = useState(() => { try { return localStorage.getItem('cube_inspection_enabled') === 'true'; } catch { return false; } });
  const [scrambleSettings, setScrambleSettings] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('cube_scramble_settings'));
      return {
        fallingMoves: saved?.fallingMoves !== false,
        disappearingMoves: saved?.disappearingMoves !== false,
        colorfulMoves: saved?.colorfulMoves === true,
      };
    } catch {
      return { fallingMoves: true, disappearingMoves: true, colorfulMoves: false };
    }
  });
  const inspection = useInspection(inspectionEnabled, timer);
  const [showDnf, setShowDnf] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [hasCompletedSolve, setHasCompletedSolve] = useState(false);
  const [hasConnectedCube, setHasConnectedCube] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const displayedSolves = useMemo(() => withPendingSolve(solves, timer.pendingSolve), [solves, timer.pendingSolve]);
  const selectedSolve = selectedId != null ? displayedSolves.find(solve => solve.id === selectedId) : null;
  const hasPendingSolve = displayedSolves !== solves;
  const summaries = useMemo(() => getSummarySelections(displayedSolves), [displayedSolves]);
  const stageChart = useMemo(() => timer.status === 'connected' ? getSolveStages(displayedSolves[0]) : null, [timer.status, displayedSolves]);
  const [feedback, setFeedback] = useState(null);
  const noticeId = useRef(0);
  const message = feedback && <Notice key={feedback.id} tone={feedback.tone}
    role={feedback.tone === 'error' ? 'alert' : 'status'}>{feedback.text}</Notice>;
  function setMessage(text, tone = 'error') {
    setFeedback(text ? { text, tone, id: ++noticeId.current } : null);
  }
  const scrambleFacelets = useMemo(() => timer.scramble ? scrambleState(timer.scramble) : SOLVED_FACELETS, [timer.scramble]);
  const running = timer.phase === 'running';
  const appUpdate = useAppUpdates(!running && !timer.recovering);
  function disconnectInactiveCube(reason = 'inactivity') {
    if (timer.phase === 'running') timer.markDnf();
    timer.disconnect(reason);
  }
  const inactivity = useCubeInactivity(timer.status === 'connected', timer.subscribeMoves, () => disconnectInactiveCube());
  const cubertReaction = useCubertReaction(timer.lastSolve, solves, timer.status, timer.phase);
  const cubertMood = cubeMood({ status: timer.status, phase: timer.phase, wrongScramble: !timer.followMoves && timer.scrambleProgress?.wrong, resting: inactivity.resting, reaction: cubertReaction, wasConnected: hasConnectedCube });
  useEffect(() => {
    if (timer.status === 'connected') setHasConnectedCube(true);
  }, [timer.status]);
  const lastInSession = useMemo(()=>timer.lastSolve && solves.find(s=>s.id===timer.lastSolve.id),[timer.lastSolve,solves]);
  const latestSolve = timer.pendingSolve || lastInSession;
  const sessionLocked = running || inspection.active || !!timer.interrupted || !!timer.pendingSolve || ['armed','saving','settling'].includes(timer.phase);
  useEffect(() => {
    if (customOpen && sessionLocked) closeCustom();
  }, [customOpen,sessionLocked,closeCustom]);
  useEffect(()=>{ if(sessionLocked) closeSessions(); },[sessionLocked,sessionPage,closeSessions]);
  useEffect(()=>{setSolvePage(0);setFilter(null);},[sessions.activeId]);
  const editor = useHomeEditor(personalization, running || timer.interrupted || inactivity.seconds !== null);
  const { active: editing, item } = editor;
  const elements = profile.home.items;
  const displayView = editing && editor.selected === 'cube' && !editor.moving ? '3D' : cubeView;
  const label = id => elements[id]?.text?.trim() || HOME_LABELS[id];
  const icon = id => <HomeIcon name={elements[id]?.icon} />;
  const battery = editing && timer.status !== 'connected' ? 85 : timer.battery;
  const connected = timer.status === 'connected';
  const connect = elements.connect || {};
  const compactConnect = connect.iconOnly || connect.text?.trim() === '';
  const showBatteryPercent = !connect.iconOnly && connect.showBatteryPercent !== false;
  const showBattery = !elements.battery?.hidden && (connected || editing) && (connect.showBatteryIcon !== false || showBatteryPercent);
  const connectLabel = timer.syncing ? 'Synchronizing…' : connected && timer.needsReset ? 'Reset required' : connected ? 'Connected' : timer.status === 'connecting' ? 'Connecting…' : label('connect');
  const batteryLabel = battery == null ? 'Battery unknown' : 'Battery '+battery+'%';
  const connectDescription = connected ? connectLabel+' · Connection options' + (showBattery ? ' · '+batteryLabel : '') : connectLabel;
  const canInspect = inspectionEnabled && timer.status === 'disconnected' && !running && !inspection.active && !timer.generating && ['idle', 'scrambling'].includes(timer.phase) && timer.scramble;
  const showTimerMetrics = !running && !inspection.active && timer.status === 'connected' && latestSolve && !latestSolve.manual;
  const inputBlocked = !!solvesState.recovery || !!sessionPage || editing || solvesState.loading || inactivity.seconds !== null || !!timer.interrupted || !!backupPreview || !!showDeleteAll || showCubePicker || showDisconnect || showMainMenu || showSettings || showPersonalization || showAccount || showDiagnostics || screen !== 'timer' || showSolves || showRecentCount || !!summaryKind || !!selectedSolve;
  const { holding, ready } = useManualTimerInput(timer, inputBlocked || customOpen);
  const rotation = useScreenRotation(!sessionLocked && !holding && !editing && !customOpen && inactivity.seconds === null && !showCubePicker);
  const shortcuts = useCubeShortcuts(timer, profile.shortcuts, inputBlocked || customOpen || inspection.active || !!rotation.request, action => {
    switch (action) {
      case 'statistics': openStatistics(); break;
      case 'resetView': homeCube.current?.resetView(); break;
      case 'simulation': setCubeView(view => view === '3D' ? '2D' : view === '2D' ? 'Off' : '3D'); break;
      case 'solves': setShowSolves(true); break;
      case 'disconnect': timer.disconnect(); break;
      case 'reset': inspection.reset(); void timer.reset(); break;
      case 'previous': inspection.reset(); timer.previousScramble(); break;
      case 'next': inspection.reset(); void timer.nextScramble(true); break;
    }
  }, notices);

  function openMenuSection(section) {
    setShowMainMenu(false);
    if (section === 'account') { setShowAccount(true); return; }
    if (section === 'layout') {
      personalization.begin();
      editor.begin(true);
    } else if (section === 'personalization') {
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

  async function handleImport(event, target=scope) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const trimmed = text.replace(/^\uFEFF/, '').trimStart();
      let result;
      if (trimmed.startsWith('{') || /\.json$/i.test(file.name)) {
        let parsed;
        try { parsed = JSON.parse(trimmed); } catch { throw new Error('The JSON file is not valid.'); }
        result = parseCsTimer(parsed) || { solves: parseBackup(trimmed), source: 'Cubert', sessions:parsed.sessions, skipped: 0, preferences: normalizePreferences(parsed.algorithmPreferences) };
      } else {
        result = parseTwistyTimer(text) || parseCsTimerCsv(text) || { solves: importSolves(text), source: 'Cubert CSV', skipped: 0 };
      }
      setImportInfo({ target, invalid: result.invalid, order: 'date', sessions:result.sessions, source: result.source, skipped: result.skipped, preferences: result.preferences, restore: false });
      setBackupPreview(result.solves);
      setSkipBackupDuplicates(true);
    } catch (err) {
      setMessage(err.message || 'Could not import the file.');
    } finally { event.target.value = ''; }
  }

  async function handleBackupExport(target=scope) {
    try {
      const saved = await saveTextFile(exportBackup(sessions.rows(target).map(row=>assign(row,sessionOf(row))), profile.algorithmPreferences, sessions.list.filter(s=>target==='all'||s.id===target)), { fileName: `cubert_solves_${new Date().toISOString().slice(0, 10)}.json`, mimeType: 'application/json' });
      if (saved) setMessage('Solves export ready.', 'success');
    } catch { setMessage('Could not export solves. Please try again.'); }
  }
  async function confirmBackupImport() {
    try {
      const result = backupPreview.length ? await importBackup(incomingRows, skipBackupDuplicates, importInfo) : { imported: [], duplicates: 0 };
      setBackupPreview(null);
      let note = result.corrections?.size ? ' Restored edits for ' + result.corrections.size + ' results.' : '';
      let partial = false;
      if (importInfo.target==='all' && importInfo.sessions) {
        try { sessions.restore(importInfo.sessions); } catch { partial = true; note=' Could not restore session names.'; }
      }
      if (importInfo.restore) {
        const ok = await personalization.setAlgorithms({ ...profile.algorithmPreferences, ...importInfo.preferences }).catch(() => false);
        if (!ok) partial = true;
        note += ok ? ' Algorithm preferences restored.' : ' Could not save or sync algorithm preferences.';
      }
      setMessage(`Imported ${result.imported.length} solves. ${result.duplicates} possible duplicates detected${skipBackupDuplicates ? ' and skipped' : ''}.${note}`, partial ? 'warning' : 'success');
    } catch (err) { setMessage(err.message || 'Could not save the backup. Nothing was imported.'); setBackupPreview(null); }
  }
  async function confirmDeleteAll() {
    if (deletingAll || ['running', 'settling', 'saving'].includes(timer.phase)) return;
    setDeletingAll(true);
    setDeleteAllError('');
    try {
      await removeAll(showDeleteAll);
      setSelectedId(null);
      setSummaryKind(null);
      setShowDeleteAll(false);
      setMessage('All solves were deleted.', 'success');
    } catch { setDeleteAllError('Could not delete the solves. Please try again.'); }
    finally { setDeletingAll(false); }
  }
  useEffect(() => { try { localStorage.setItem('cube_simulation_view', cubeView); } catch { /* Keep the choice for this session. */ } }, [cubeView]);
  useEffect(() => { try { localStorage.setItem('cube_inspection_enabled', String(inspectionEnabled)); } catch { /* Keep the choice for this session. */ } }, [inspectionEnabled]);
  useEffect(() => { try { localStorage.setItem('cube_hide_time', String(hideTime)); } catch { /* Keep the choice for this session. */ } }, [hideTime]);
  useEffect(() => {
    try { localStorage.setItem('cube_hide_simulation', String(hideSimulation)); } catch { /* Session only. */ }
  }, [hideSimulation]);
  useEffect(() => {
    try { localStorage.setItem('cube_scramble_settings', JSON.stringify(scrambleSettings)); }
    catch { /* Keep the choice for this session. */ }
  }, [scrambleSettings]);
  useEffect(() => {
    setShowDnf(false);
    if (!running || timer.status !== 'connected' || !Number.isFinite(timer.lastMoveAt)) return;
    const delay = Math.max(0, 1500 - (performance.now() - timer.lastMoveAt));
    const timeout = setTimeout(() => setShowDnf(true), delay);
    return () => clearTimeout(timeout);
  }, [running, timer.status, timer.lastMoveAt]);
  useEffect(() => {
    function onBack({ state }) {
      if (running || inspection.active || timer.interrupted) {
        history.replaceState({ screen }, '');
        return;
      }
      const next = ['statistics', 'training'].includes(state?.screen) ? state.screen : 'timer';
      setScreen(next);
      setRecordId(next === 'statistics' ? state.recordId ?? null : null);
      setShowAlgorithms(next === 'statistics' && !!state.algorithms);
      if (state?.algorithms) setAlgorithmInitialSet(state.algorithms.set);
    }
    window.addEventListener('popstate', onBack);
    function onKey(event) { if (screen !== 'timer' && event.key === 'Escape' && history.state?.recordId == null && !document.querySelector('.modal-window[role="dialog"]')) history.back(); }
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('popstate', onBack); window.removeEventListener('keydown', onKey); };
  }, [screen, running, inspection.active, timer.interrupted]);
  function navigateTo(next) {
    if (screen === next) return;
    if (screen === 'timer') history.pushState({ screen: next }, '');
    else history.replaceState({ screen: next }, '');
    setScreen(next);
  }
  function openStatistics() { setFilter(null); navigateTo('statistics'); }
  function openTraining() { navigateTo('training'); }
  return (
    <AlgorithmProvider personalization={personalization} solves={allSolves} active={showStatistics || !!selectedSolve}>
    <main data-readable={profile.improveReadability && profile.backgroundMode !== 'none' && (profile.backgroundMode === 'custom' ? personalization.hasActiveBackground : ['ocean','sunset'].includes(profile.theme))} {...editor.handlers} data-cubert-mouth-animations={cubertMouthAnimations}
      data-cubert-face={cubertFace}
      className={`app${running ? ' is-solving' : ''}${editing ? ' editing-home' : ''}${editing && editor.selected ? ' editing-item' : ''}`}>
      <div className="home-notices" ref={notices}>
        {!running && appUpdate && <Notice homeProps={item('notice')} key={`app-update-${appUpdate.versionCode}`} icon="Download" title={`Cubert ${appUpdate.versionName} is available`}><a href={appUpdate.apkUrl} rel="noopener noreferrer">Download update</a></Notice>}
        {timer.message && !timer.recovering && <CubeNotice homeProps={item('notice')} key={timer.message} message={timer.message} />}
        {solvesState.recovery && <HistoryRescue state={solvesState} sessions={sessions.list}/>}
        {error && !solvesState.recovery && <Notice homeProps={item('notice')} role="alert" key={error}>{error}</Notice>}
        {auth.error && <Notice homeProps={item('notice')} role="alert" title="Account error" key={auth.error}>{auth.error}</Notice>}
        {auth.user && solvesState.syncStatus === 'error' && <Notice homeProps={item('notice')} role="alert">Transfers are unavailable. Results remain on this device. <button onClick={() => { void reload().catch(() => {}); }}>Retry</button></Notice>}
        {editing && editor.selected === 'notice' && !timer.message && !appUpdate && !error && <Notice homeProps={item('notice')} title="Example notification" icon="Cube">Cube position synchronized.</Notice>}
      </div>
      <header className="app-header">
        <div className="connection-controls">
          <button {...item('connect')} onClick={startCubeConnection} disabled={!!solvesState.recovery || timer.status === 'connecting'}
            aria-busy={!!timer.syncing} data-icon-only={compactConnect} title={connectDescription} aria-label={connectDescription}>
            {connected && !timer.syncing && !timer.needsReset && <i className="connected-dot" aria-hidden="true" />}
            {timer.syncing && <i className="cube-sync-spinner" aria-hidden="true"/>}
            {!timer.syncing && connect.showConnectionIcon !== false && <HomeIcon name={connect.icon ?? 'Bluetooth'} />}
            {!compactConnect && connectLabel}
            {!timer.syncing && showBattery && <span data-low={battery != null && battery <= 15} {...item('battery')} className="battery" aria-label={batteryLabel}>
            {connect.showBatteryIcon !== false && <HomeIcon name={elements.battery?.icon} value={battery}>
              <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="7" width="17" height="10" rx="2"/><path d="M22 10v4"/><rect x="5" y="9" width={battery == null ? 0 : 13 * Math.max(0, Math.min(100, battery)) / 100} height="6" fill="currentColor" stroke="none"/></svg>
            </HomeIcon>}{showBatteryPercent && (battery == null ? '—' : battery+'%')}
            </span>}
          </button>
        </div>
        <SessionButton iconOnly={elements.session?.iconOnly} hideName={elements.session?.hideName} {...item('session')} session={sessions.active} disabled={sessionLocked} onClick={e=>{
          const rect=e.currentTarget.getBoundingClientRect();
          setMessage('');
          setSessionPage({top:Math.max(8,Math.min(rect.bottom+10,window.innerHeight-260)), left:rect.left+rect.width/2});
        }}/>
        <button {...item('menu')} type="button" className="settings-button" aria-label="Open menu" title="Menu" onClick={() => setShowMainMenu(true)}>
          <HomeIcon name={elements.menu?.icon}><SlidersIcon className="main-menu-trigger-icon" /></HomeIcon>
        </button>
      </header>
      {shortcuts.pending && <aside key={shortcuts.pending} className="shortcut-banner timed-notice" role="status" style={{ '--notice-duration': confirmationMs + 'ms' }}>
        <div className="notice-symbol"><HomeIcon name="Bolt" /></div>
        <div><strong>{shortcutLabels[shortcuts.pending]}?</strong>
          <span>Pause, then turn <b>U4</b> within {confirmationMs / 1000}s to confirm.</span>
          {shortcuts.pending === 'reset' && <span>Only reset a solved cube.</span>}
        </div>
        <button type="button" onClick={shortcuts.cancel}>Cancel</button>
      </aside>}
      <section style={{ ...Object.fromEntries(profile.home.rows.map((id, i) => ['--row-' + id, i])) }} className={`timer-panel${timer.status === 'disconnected' ? ' manual-timer' : ''}`}>
        <div className="timer-controls solve-hidden"><button {...item("previous")} onClick={() => { inspection.reset(); timer.previousScramble(); }} disabled={timer.phase === 'settling' || timer.phase === 'saving'} aria-label="Previous scramble"><HomeIcon name={elements.previous?.icon || 'Arrow'} /></button><button {...item("reset")} onClick={() => { inspection.reset(); timer.reset(); }} disabled={timer.phase === 'settling' || timer.phase === 'saving'} aria-label="Reset cube state to solved" title="Solve the physical cube first, then reset its tracked position"><HomeIcon name={elements.reset?.icon ?? 'Restart'} />{elements.reset?.text || 'Reset'}</button><button {...item("next")} onClick={() => { inspection.reset(); timer.nextScramble(); }} disabled={timer.phase === 'settling' || timer.phase === 'saving'} aria-label="Next scramble"><HomeIcon name={elements.next?.icon || 'Arrow'} reverse /></button></div>
        <ScrambleDisplay homeProps={item('scramble')} shape={elements.scramble?.shape} key={timer.scramble}
          onEdit={!editing && !sessionLocked && timer.phase === 'scrambling' && !timer.generating ? () => setCustomOpen(true) : null}
          scramble={timer.scramble} progress={timer.followMoves ? null : timer.scrambleProgress} phase={timer.phase} readyToSolve={timer.readyToSolve}
          bubble={displayView === '3D' && cubeTexture === 'cubert'} scrambleSettings={scrambleSettings} />
        <div {...item('cube')} className="home-cube" hidden={running && hideSimulation}>
        {displayView === 'Off' && <div aria-label={running && !timer.manual ? 'Cube state' : 'Scramble target'}><Cube2D facelets={running && !timer.manual ? timer.facelets : scrambleFacelets} /></div>}
        {displayView === '2D' && <Cube2D facelets={timer.facelets} />}
        {displayView === '3D' && <Suspense fallback={<p>Loading view…</p>}><Cube3D viewRef={homeCube} interactive={!editing} facelets={timer.facelets} subscribeMoves={timer.subscribeMoves} texture={cubeTexture} mood={cubertMood} /></Suspense>}
        </div>
        <div className={`timer-result${showTimerMetrics || editing ? ' has-metrics' : ''}`}>
          <div {...item('timer')} className={`timer-display ${timer.phase}`} aria-label={inspection.active ? 'Inspection time remaining' : running && hideTime ? 'Time hidden' : undefined}>
            {inspection.active ? (inspection.remaining / 1000).toFixed(2)
              : (running || timer.recovering) && hideTime ? <span className="masked-time" role="status">
                <svg viewBox="0 0 100 24" fill="currentColor" aria-hidden="true">
                  {[8, 24, 76, 92].map(x => <circle key={x} cx={x} cy="12" r="4.5" />)}
                  <path transform="translate(38)" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
                    d="M3 3l18 18M9.8 5.3Q11 5 12 5c6 0 10 7 10 7s-1 2-3 4M6.2 6.2C3.5 8 2 12 2 12s4 7 10 7q2 0 4-1M10 10a3 3 0 0 0 4 4" />
                </svg>
                <span>Timer running</span>
              </span>
              : running && Number.isFinite(timer.startedAt) ? <RunningTime startedAt={timer.startedAt} />
              : !running && latestSolve && (latestSolve.dnf || latestSolve.plus2 || latestSolve.unverifiedTime) && !timer.interrupted ? formatSolveTime(latestSolve)
              : (timer.lastSolve && !latestSolve && !running && !timer.interrupted ? 0 : timer.elapsed / 1000).toFixed(2)}
          </div>
          {(editing || showTimerMetrics) && <TimerMetrics solve={latestSolve} item={item} icons={elements} example={!showTimerMetrics} />}
        </div>
        {!running && <div className="timer-caption">
          {(editing || (showTimerMetrics && Array.isArray(latestSolve.moves) && latestSolve.moves.length > 0 && Number.isFinite(latestSolve.count))) && <div {...item('moves')} className="timer-moves">{icon('moves')}{showTimerMetrics ? latestSolve.count : 62} moves</div>}
          {inspection.active && <p {...item('hint')} className="manual-hint" role="status">{inspection.remaining > 0 ? 'Inspection' : 'Inspection ended — start solving'}</p>}
          {(canInspect || (editing && editor.selected === 'inspection')) && <button {...item('inspection')} type="button" onClick={inspection.start}>{label('inspection')}</button>}
          {timer.status === 'connected' && !timer.syncing && !timer.needsReset && !running && !['armed', 'correcting', 'postsolve-correcting', 'settling', 'saving'].includes(timer.phase) && (timer.phase !== 'scrambling' ? <p {...item('hint')}>Ready</p> : !hasCompletedSolve && (!timer.lastSolve || timer.lastSolve.dnf) && <p {...item('hint')}>Follow the scramble</p>)}
          {!hasStarted && !holding && !inspection.active && timer.status !== 'connected' && <p {...item('hint')} className="manual-hint">{label('hint')}</p>}
          {timer.status === 'disconnected' && !running && holding && <p {...item('hint')} className="manual-hint">{ready ? 'Release to start' : 'Keep holding…'}</p>}
        </div>}
        {holding && <div className={`manual-progress${ready ? ' is-ready' : ''}`} aria-label="Hold to start"><span /></div>}
        {editing && editor.selected === 'dnf' && <button {...item('dnf')}>{label('dnf')}</button>}
        {running && (timer.status === 'disconnected' || showDnf) && <button {...item('dnf')} onClick={timer.markDnf}>{label('dnf')}</button>}
      </section>
      {showCubePicker && <CubePicker onClose={closeCubePicker} onConnect={id => { setShowCubePicker(false); timer.connect(id ? { expectedDeviceId: id } : {}); }} />}
      {showDisconnect && timer.status === 'connected' && <Modal title="Disconnect cube?" onClose={closeDisconnect} className="disconnect-window">{showBattery && <p>{batteryLabel}</p>}<p>Do you want to disconnect the cube?</p><div className="disconnect-actions"><button onClick={closeDisconnect}>Cancel</button><button className="disconnect-confirm" onClick={() => { closeDisconnect(); timer.disconnect(); }}>Disconnect</button></div></Modal>}
      <HomeSummary item={item} profile={profile} editing={editing} chart={stageChart} solves={displayedSolves} summaries={summaries}
        openSolve={setSelectedId} openSummary={setSummaryKind} openList={() => setShowSolves(true)} />
      <section {...item('recentGroup')} className="recent-solves">
        <div className="section-heading">
          <h2 {...item("recent")}>{label('recent')}</h2>
          <div className="recent-actions">
            {!elements.more?.hidden && <button className="recent-visible-count" type="button"
              aria-haspopup="dialog" aria-expanded={showRecentCount} aria-label={'Number of recent solves, limit ' + profile.tiles.recentCount}
              disabled={personalization.saving || personalization.backgroundLoading}
              onClick={() => setShowRecentCount(true)}>
              {visibleRecentCount(profile.tiles, displayedSolves.length, elements.result?.hidden)}
              <HomeIcon name="Chevron" />
            </button>}
            <button {...item("more")} onClick={() => setShowSolves(true)}>{icon("more")}{label('more')}</button>
          </div>
        </div>
        <RecentRows style={elements.result} solves={displayedSolves} tiles={profile.tiles} editing={editing} pending={hasPendingSolve} item={item} onOpen={setSelectedId} />
      </section>
      {showRecentCount && <RecentCountDialog value={profile.tiles.recentCount} onChange={changeRecentCount} onClose={closeRecentCount} />}
      {showSolves && !selectedSolve && <Modal title="All solves" className="solve-list-window" onClose={closeSolves}><Suspense fallback={<p>Loading solves…</p>}><SolveList solves={solves} onSelect={setSelectedId} sortBy={solveSort} setSortBy={setSolveSort} direction={solveDirection} setDirection={setSolveDirection} page={solvePage} setPage={setSolvePage} includeDnf={includeDnf} setIncludeDnf={setIncludeDnf} /></Suspense></Modal>}
      {summaryKind && !selectedSolve && <AverageDetails kind={summaryKind} summary={summaries[summaryKind]}
        total={displayedSolves.length} onClose={closeSummary} onSelect={setSelectedId} />}
      {selectedSolve && !sessionPage && <Modal title="Solve analysis" onClose={closeSolveDetail} showHeader={false} className="solve-analysis-window"><Suspense fallback={<p>Loading solve…</p>}><SolveDetail onMove={sessions.list.some(s=>!s.archived && s.id!==sessions.activeId) && !sessionLocked ? ()=>setSessionPage('move') : null} key={selectedId} solve={selectedSolve} solves={displayedSolves} onUpdateSolve={update} texture={cubeTexture} onClose={closeSolveDetail} onUpdate={async change => { await timer.waitForSave(selectedId); return update(selectedId, change); }} onDelete={async () => { await timer.waitForSave(selectedId); await remove(selectedId); setSelectedId(null); }} onReuseScramble={async () => { try { await timer.waitForSave(selectedId); timer.reuseScramble(selectedSolve.scramble, selectedSolve.customScramble); setSelectedId(null); setShowSolves(false); setSummaryKind(null); } catch { /* The interrupted-save dialog explains the failure. */ } }} /></Suspense></Modal>}
      {!editing && !running && !inspection.active && screen === 'timer' && <BottomNavigation size={profile.navTimerSize} onStatistics={openStatistics} onTraining={openTraining}
          statsIcon={elements.statistics?.icon} statsLabel={label('statistics')} />}
      {editing && <Suspense fallback={<div className="home-editor">Loading editor…</div>}><HomeEditor cubeView={cubeView} editor={editor} model={personalization} onReturn={() => editor.direct ? personalization.cancel() : setShowPersonalization(true)} /></Suspense>}
      {showStatistics && recordSolve && <Modal title="Reconstruction" className="reconstruction-window" onClose={closeRecord}>
        <Suspense fallback={<p>Loading reconstruction…</p>}>
          <RecordReplay solve={recordSolve} texture={cubeTexture} onUpdate={change => update(recordSolve.id, change)} />
        </Suspense>
      </Modal>}
      {showStatistics && <div className="stats-overlay stats-palette" {...statisticsAppearance(profile)} inert={!!recordSolve} role="dialog" aria-modal="true" aria-label="Statistics">
        <div className="stats-window">
          {message}
          {showAlgorithms && <Suspense fallback={<p>Loading algorithms…</p>}><Algorithms solves={statsSolves} onClose={closeAlgorithms} initialSet={algorithmInitialSet} texture={cubeTexture} onUpdateSolve={update} /></Suspense>}
          <div hidden={showAlgorithms}>
            <Suspense fallback={<p>Loading statistics…</p>}><Statistics sessions={sessions.list} scope={scope} onScope={setFilter} solves={statsSolves} onReplay={openRecord} onOpenSet={(name,id) => { history.pushState({ screen: 'statistics', algorithms: { set: name, id } }, ''); setAlgorithmInitialSet(name); setShowAlgorithms(true); }}>
              <div className="csv-actions"><label className="file-button">Import solves<input type="file" accept=".json,.csv,.txt,application/json,text/csv,text/plain" onChange={handleImport} /></label><button onClick={()=>handleBackupExport()} disabled={!statsSolves.length}>Export solves</button><button className="disconnect-confirm" disabled={!statsSolves.length || solvesState.loading || ['running', 'settling', 'saving'].includes(timer.phase)} onClick={() => { setDeleteAllError(''); setShowDeleteAll(scope); }}>Delete all solves</button></div>
            </Statistics></Suspense>
          </div>
        </div>
        {!showAlgorithms && !running && !inspection.active && <BottomNavigation size={profile.navTimerSize} statistics onTraining={openTraining} />}
      </div>}
      {screen === 'training' && !running && !inspection.active && <section className="training-page" role="dialog" aria-modal="true" aria-label="Training">
        <div className="training-content">
          <svg viewBox="0 0 120 120" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="60" cy="60" r="59" stroke="none" fill="currentColor" opacity=".1" />
            <path d="M37 67v19m46-19v19M29 86h16m30 0h16M37 44v-6m46 6v-6" />
            <rect x="23" y="44" width="74" height="23" rx="4" />
            <path d="M28 65l13-19h10L38 65zm23 0 13-19h10L61 65zm23 0 13-19h8L84 65z" fill="currentColor" stroke="none" />
            <path d="M60 22v9m-14-5 4 7m24-7-4 7" strokeWidth="3" />
          </svg>
          <h1>Training</h1>
          <p>Coming soon</p>
        </div>
        <BottomNavigation size={profile.navTimerSize} training onStatistics={openStatistics} />
      </section>}
      {showMainMenu && <Modal title="Menu" onClose={closeMainMenu} className="main-menu-modal"><MainMenu onSelect={openMenuSection} /></Modal>}
      {showSettings && <Modal title="Settings" onClose={closeSettings} className="settings-modal">
        <GeneralSettings personalization={personalization} cubeView={cubeView} setCubeView={setCubeView} cubeTexture={cubeTexture}
          setCubeTexture={personalization.setCubeTexture} textureBusy={personalization.saving || personalization.backgroundLoading}
          cubertFace={cubertFace} setCubertFace={setCubertFace}
          cubertMouthAnimations={cubertMouthAnimations} setCubertMouthAnimations={setCubertMouthAnimations}
          hideTime={hideTime} setHideTime={setHideTime} inspectionEnabled={inspectionEnabled} setInspectionEnabled={setInspectionEnabled}
          hideSimulation={hideSimulation} setHideSimulation={setHideSimulation}
          scrambleSettings={scrambleSettings} setScrambleSettings={setScrambleSettings}
          onManageCubes={() => { closeSettings(); setShowCubePicker(true); }}
          onDiagnostics={() => { closeSettings(); setShowDiagnostics(true); }} />
      </Modal>}
      {showPersonalization && <Modal title="Personalization" onClose={closePersonalization} className="settings-modal"><Suspense fallback={<p>Loading personalization…</p>}><Personalization model={personalization} onClose={closePersonalization} onEditHome={() => { setShowPersonalization(false); editor.begin(); }} /></Suspense></Modal>}
      {showAccount && <Modal title="Account & sync" className="account-panel" onClose={() => setShowAccount(false)}><AccountPanel auth={auth} syncStatus={solvesState.syncStatus} onSync={reload} onGuest={() => setShowAccount(false)} devices={solvesState.devices} outgoingTransfers={solvesState.outgoingTransfers} transferMessage={solvesState.transferMessage} transferWarnings={solvesState.transferWarnings} onSend={solvesState.sendTransfer} onCancelTransfer={solvesState.cancelTransfer} onClearWarnings={solvesState.clearTransferWarnings} /></Modal>}
      {showDiagnostics && <Modal title="Connection diagnostics" className="diagnostics-panel" onClose={() => setShowDiagnostics(false)}><CubeDiagnostics getDiagnostics={timer.getDiagnostics} clearDiagnostics={timer.clearDiagnostics} /></Modal>}
      {sessionPage && <Sessions model={sessions} initial={sessionPage.top?'switch':sessionPage} anchor={sessionPage} onClose={closeSessions} onMoved={()=>{setSelectedId(null);setSummaryKind(null);closeSessions();}} onImport={handleImport} onExport={handleBackupExport} message={message} solve={sessionPage==='move'?selectedSolve:null}/>}
      {backupPreview && <Modal title="Import solves" className="import-summary" onClose={() => setBackupPreview(null)}>
        <label className="session-import">Destination<select value={importInfo.target} onChange={event=>setImportInfo({...importInfo,target:event.target.value})}>
          <option value="all">Original sessions (default: Main Session)</option>
          {sessions.list.map(s=><option key={s.id} value={s.id}>{s.name}{s.archived?' (archived)':''}</option>)}
        </select></label>
        <p>Source: <strong>{importInfo?.source}</strong></p><p>Results in file: <strong>{backupPreview.length}</strong></p>
        {importInfo?.skipped > 0 && <p>Skipped unsupported puzzle results: <strong>{importInfo.skipped}</strong></p>}
        {importInfo.invalid > 0 && <p>Skipped missing or invalid times: <strong>{importInfo.invalid}</strong></p>}
        <label className="session-import">Order<select value={importInfo.order} onChange={e => setImportInfo({...importInfo,order:e.target.value})}>
          <option value="date">Merge by date</option><option value="append">Append as older history</option>
        </select></label>
        <p>Possible duplicates: <strong>{plan.duplicates}</strong></p>
        <p>Dates, sessions, moves and penalties are compared. Repeated attempts within this file are preserved.</p>
        {!!plan.conflicts.length && <details><summary>Different replay edits · {plan.conflicts.length}</summary>
          <p>Both versions are kept by default.</p>
          {plan.conflicts.slice(0,20).map(({existing, incoming},i) => <div key={i}>
            {[existing, incoming].map((row, source) => <p key={source}>
              <strong>{source ? 'File' : 'Device'}</strong> · {formatSolveTime(row)} · {recentDate(row)?.toLocaleString() ?? 'Undated'} · {sessions.list.find(s => s.id === sessionOf(row))?.name ?? sessionOf(row)}
            </p>)}
          </div>)}
        </details>}
        {plan.conflicts.some(c => c.canMerge) && <label className="backup-choice"><input type="checkbox" checked={!!importInfo.mergeEdits}
          onChange={e=>setImportInfo({...importInfo,mergeEdits:e.target.checked})}/>Apply missing edits to matching IDs only</label>}
        <label className="backup-choice"><input type="checkbox" checked={skipBackupDuplicates} onChange={event => setSkipBackupDuplicates(event.target.checked)} /> Skip possible duplicates</label>
        {Object.keys(importInfo.preferences || {}).length > 0 && <label className="backup-choice">
          <input type="checkbox" checked={importInfo.restore} onChange={event => setImportInfo({ ...importInfo, restore: event.target.checked })} />
          Restore algorithm levels and selections ({Object.keys(importInfo.preferences).length}). Replace matching preferences.
        </label>}
        <div className="csv-actions"><button onClick={() => setBackupPreview(null)}>Cancel</button><button onClick={confirmBackupImport}>Import results</button></div>
      </Modal>}
      {showDeleteAll && <Modal title="Delete all solves?" className="disconnect-window" onClose={() => { if (!deletingAll) setShowDeleteAll(false); }}><p>Permanently delete {sessions.rows(showDeleteAll).length} solves from <strong>{showDeleteAll==='all'?'all sessions':sessions.list.find(s=>s.id===showDeleteAll)?.name}</strong>? This cannot be undone.</p><p>Export solves first if you want to keep a copy.</p>{deleteAllError && <p role="alert" className="error">{deleteAllError}</p>}<div className="disconnect-actions"><button disabled={deletingAll} onClick={() => setShowDeleteAll(false)}>Cancel</button><button className="disconnect-confirm" disabled={deletingAll || ['running', 'settling', 'saving'].includes(timer.phase)} onClick={confirmDeleteAll}>{deletingAll ? 'Deleting…' : 'Delete all solves'}</button></div></Modal>}
      {timer.interrupted && timer.failedSolve && <UnsavedSolve timer={timer} solve={assign(timer.failedSolve, originalSessionId ?? sessions.activeId)} sessions={sessions.list}/>}
      {timer.recovering && <Modal title="Recovering solve" onClose={() => {}} showHeader={false} className="solve-recovery">
        <h2>{timer.status === 'connected' ? 'Checking moves…' : 'Reconnecting cube…'}</h2>
        {!hideTime && <strong className="recovery-time"><RunningTime startedAt={timer.startedAt} /></strong>}
        <p role="status">The timer is still running. Keep the cube close. Cubert will verify the moves before resuming.</p>
        {timer.canRejoin && <button className="primary-action" onClick={() => timer.connect()}>Reconnect same cube</button>}
        <div className="csv-actions"><button onClick={() => timer.resolveInterrupted(true)}>Stop and save DNF</button></div>
      </Modal>}
      {timer.interrupted && !timer.failedSolve && !timer.recovering && <Modal title="Solve interrupted" onClose={() => {}} showHeader={false}><h2>Solve interrupted</h2><p>{timer.interrupted}</p><p>Save this attempt as DNF or discard it. Solve the cube and press Reset before using it again.</p><div className="csv-actions"><button onClick={() => timer.resolveInterrupted(true)}>Save DNF</button><button onClick={() => timer.resolveInterrupted(false)}>Discard attempt</button></div></Modal>}
      {inactivity.seconds !== null && <CubeInactivityDialog seconds={inactivity.seconds} onConfirm={inactivity.confirm} onDisconnect={() => disconnectInactiveCube('user')} running={running} />}
      {customOpen && <CustomScramble timer={timer} onClose={closeCustom} />}
      {rotation.request && <aside key={rotation.request.id} className="rotation-prompt timed-notice"
        data-landscape={rotation.request.landscape} aria-label="Screen rotation"
        onPointerDown={event => event.stopPropagation()}>
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 19a13 13 0 0 1 4-13M2 6h5v5M29 13a13 13 0 0 1-4 13m5 0h-5v-5"/>
          <rect x="10" y="5" width="12" height="22" rx="2.5"/>
        </svg>
        <strong role="status">Rotate screen?</strong>
        <button onClick={() => rotation.respond(false)}>Stay</button>
        <button className="rotation-accept" aria-label={rotation.request.landscape ? 'Rotate to landscape' : 'Rotate to portrait'} onClick={() => rotation.respond(true)}>Rotate</button>
      </aside>}
    </main>
    </AlgorithmProvider>
  );
}
import LaunchScreen from './components/LaunchScreen.jsx';
