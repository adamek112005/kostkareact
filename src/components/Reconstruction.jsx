import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildReconstruction, reconstructionDisplayStages, reconstructionTimeLabel, replayStepInterval } from '../domain/reconstruction.js';
import { replayEvent } from '../domain/cubeAnimation.js';
import { formatSolveTime } from '../domain/statistics.js';
import { catalogInterpretations } from '../domain/reconstructionCatalog.js';
import { buildEditedTimeline, parseEditedMoves, reconstructionSource, reconstructionStageKey, reconstructionStageEdits } from '../domain/reconstructionEdits.js';
import { copyText } from '../services/nativeUtilities.js';
import { reconstructionCopyText } from '../domain/reconstructionCopy.js';

const Cube3D = lazy(() => import('./Cube3D.jsx'));

function stageCase(stage) {
  if (stage.kind === 'cross') return stage.chip || null;
  if (stage.caseId === 'skip') return stage.kind === 'oll' && stage.end > stage.start ? 'AUF' : 'Skip';
  if (stage.caseId == null || stage.caseId === 'other') return null;
  if (stage.kind === 'slot') return `F2L ${stage.caseId}`;
  if (stage.kind === 'oll') return `OLL ${stage.caseId}`;
  if (stage.kind === 'pll') return `PLL ${stage.caseId}`;
  return null;
}

export default function Reconstruction({ solve, texture = 'cubert', onUpdate, initialStage }) {
  const data = useMemo(() => buildReconstruction(solve), [solve]);
  const displayStages = useMemo(() => reconstructionDisplayStages(data.stages), [data]);
  // When uncertainty is marked per move, reliable pairs elsewhere can still
  // be inferred. Old solves marked only globally remain conservative.
  const inferSlices = !solve.timingApproximate || data.moves.some(move => move.approximate);
  const catalogGroups = useMemo(() => catalogInterpretations(data.moves, data.stages, { allowTimedSlices: inferSlices, states: data.states }), [data, inferSlices]);
  const source = useMemo(() => reconstructionSource(solve), [solve]);
  const saved = solve.reconstructionEdits;
  const validEdits = [1, 2].includes(saved?.version) && saved.source === source && saved.stages && typeof saved.stages === 'object' && !Array.isArray(saved.stages);
  const edits = useMemo(() => validEdits ? reconstructionStageEdits(saved, data) : {}, [saved, data, validEdits]);
  const timeline = useMemo(() => {
    try { return buildEditedTimeline(data, catalogGroups, edits, inferSlices); }
    catch { return { ...buildEditedTimeline(data, catalogGroups, {}, inferSlices), error: 'Saved edits are invalid and could not be applied.' }; }
  }, [data, catalogGroups, saved, validEdits, inferSlices]);
  const steps = timeline.steps;
  const copyContent = reconstructionCopyText(solve.scramble, data.orientation, steps);
  const [index, setIndex] = useState(() => {
    const stage = data.stages.findIndex(entry => entry.kind === initialStage && entry.end > entry.start);
    if (stage < 0) return 0;
    const position = steps.findIndex(step => step.stageIndex >= stage);
    return position < 0 ? steps.length : position;
  });
  const [playing, setPlaying] = useState(false);
  const [mode, setMode] = useState(data.hasTiming ? 'original' : 'even');
  const [speed, setSpeed] = useState(1);
  const [cubeVersion, setCubeVersion] = useState(0);
  const [cubeReady, setCubeReady] = useState(false);
  const stepping = useRef(false);
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');
  const [editError, setEditError] = useState('');
  const [saving, setSaving] = useState(false);
  const [copyMessage, setCopyMessage] = useState('');
  const subscriber = useRef(null);
  const inFlight = useRef(false);
  const generation = useRef(0);
  const camera = useRef(null);
  const stageList = useRef(null);
  const rawIndex = index > 0 ? steps[index - 1]?.end ?? 0 : 0;
  const subscribe = useCallback(listener => {
    subscriber.current = listener;
    setCubeReady(true);
    return () => { if (subscriber.current === listener) subscriber.current = null; };
  }, []);
  const seek = useCallback(next => {
    generation.current++;
    stepping.current = false;
    inFlight.current = false;
    setPlaying(false);
    setCubeReady(false);
    setIndex(Math.max(0, Math.min(steps.length, next)));
    setCubeVersion(value => value + 1);
  }, [steps.length]);
  function stepOnce(direction) {
    const next = index + direction;
    const step = steps[Math.min(index, next)];
    // Rapid repeat taps still advance exactly one index per click, with no
    // backlog of stale transitions after the user stops stepping.
    if (!step || playing || stepping.current || !subscriber.current ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      seek(next);
      return;
    }
    stepping.current = true;
    subscriber.current(replayEvent(step, 155, direction < 0));
    setIndex(next);
  }
  const onComplete = useCallback(() => {
    if (stepping.current) { stepping.current = false; return; }
    if (!inFlight.current) return;
    inFlight.current = false;
    setIndex(value => Math.min(steps.length, value + 1));
  }, [steps.length]);
  useEffect(() => {
    if (!playing || !cubeReady || inFlight.current) return undefined;
    if (index >= steps.length) { setPlaying(false); return undefined; }
    const interval = replayStepInterval(data.moves, steps, index, mode, speed);
    const animationTime = Math.max(16, Math.min(220 / speed, interval));
    const currentGeneration = generation.current;
    const timeout = setTimeout(() => {
      if (currentGeneration !== generation.current || !subscriber.current) return;
      inFlight.current = true;
      const step = steps[index];
      subscriber.current(replayEvent(step, animationTime));
    }, Math.max(0, interval - animationTime));
    return () => clearTimeout(timeout);
  }, [playing, cubeReady, index, mode, speed, data, steps]);
  useEffect(() => {
    const list = stageList.current;
    if (!list) return;
    if (index === 0) { list.scrollTo({ top: 0, behavior: 'auto' }); return; }
    const active = list.querySelector('[aria-current="step"]');
    if (!active) return;
    const bounds = list.getBoundingClientRect();
    const target = active.getBoundingClientRect();
    const offset = target.top < bounds.top ? target.top - bounds.top : target.bottom > bounds.bottom ? target.bottom - bounds.bottom : 0;
    if (offset) list.scrollBy({ top: offset + (offset > 0 ? 8 : -8), behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [index]);
  const playPause = () => {
    if (playing) { seek(index); return; }
    if (index >= steps.length || stepping.current) seek(index >= steps.length ? 0 : index);
    setPlaying(true);
  };
  function openEditor(stage) {
    const stageIndex = stage.indices[0];
    const keys = stage.indices.map(index => reconstructionStageKey(data.stages[index], index));
    setEditing({ key: keys[0], keys, stageIndex });
    const text = stage.indices.map((index, offset) => {
      const source = data.stages[index];
      if (Object.hasOwn(edits, keys[offset])) return edits[keys[offset]];
      const recorded = data.moves.slice(source.start, source.end).map(move => move.m);
      return (stage.kind === 'slot' ? recorded.filter(move => !/^[MESxyz]/i.test(move)) : recorded).join(' ');
    }).join(' ');
    setDraft(text.trim());
    setEditError('');
    const position = steps.findIndex(step => step.stageIndex >= stageIndex);
    seek(position < 0 ? steps.length : position);
  }
  async function saveEdit(remove = false) {
    if (!editing || !onUpdate || saving) return;
    try {
      const next = { ...edits };
      if (remove) editing.keys.forEach(key => { delete next[key]; });
      else {
        next[editing.key] = parseEditedMoves(draft).join(' ');
        editing.keys.slice(1).forEach(key => { next[key] = ''; });
      }
      setSaving(true); setEditError('');
      await onUpdate({ reconstructionEdits: Object.keys(next).length ? { version: 2, source, stages: next } : null });
      setEditing(null); seek(0);
    } catch (error) { setEditError(error?.message || 'Could not save reconstruction changes.'); }
    finally { setSaving(false); }
  }
  async function copyReconstruction(value, label) {
    try { await copyText(value); setCopyMessage(`${label} copied.`); }
    catch { setCopyMessage(`Could not copy ${label.toLowerCase()}.`); }
  }
  return <section className="reconstruction">
    <p className="reconstruction-intro">{formatSolveTime(solve)} · Scramble: <code>{solve.scramble || '—'}</code></p>
    <div className="csv-actions"><button type="button" disabled={!copyContent.scramble} onClick={() => copyReconstruction(copyContent.scramble, 'Scramble')}>Copy scramble</button><button type="button" disabled={!copyContent.moves} onClick={() => copyReconstruction(copyContent.moves, 'Moves')}>Copy moves</button><button type="button" disabled={!copyContent.all} onClick={() => copyReconstruction(copyContent.all, 'All')}>Copy all</button>{copyMessage && <span role="status">{copyMessage}</span>}</div>
    {data.error && <p className="reconstruction-warning">{data.error}</p>}
    {data.warnings?.map(warning => <p className="reconstruction-warning" key={warning}>{warning}</p>)}
    {saved && !validEdits && <p className="reconstruction-warning">Saved edits do not match these recorded moves and were not applied.</p>}
    {timeline.error && <p className="reconstruction-warning">{timeline.error}</p>}
    {timeline.omittedF2lMoves > 0 && <p className="reconstruction-warning">Middle-layer moves and rotations in F2L were omitted from playback. The resulting cube position may differ from the recording.</p>}
    {validEdits && <p className="reconstruction-warning">Edited replay only; recorded moves and solve statistics are unchanged. Stage timings are approximate.{!timeline.solved && ' This edited replay does not end with a solved cube.'}</p>}
    {data.moves.length > 0 && <>
      <Suspense fallback={<p>Loading cube…</p>}><Cube3D key={cubeVersion} facelets={steps[index - 1]?.after || data.states[0]} subscribeMoves={subscribe} texture={texture} replay onTurnComplete={onComplete} initialRotation={camera.current} onViewRotationChange={value => { camera.current = value; }} /></Suspense>
      <div className="reconstruction-controls" aria-label="Playback controls">
        <button onClick={() => seek(0)} disabled={index === 0 && !playing} aria-label="Go to start">⏮</button>
        <button onClick={() => stepOnce(-1)} disabled={index === 0 && !playing} aria-label="Previous move" title="Previous move"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><g transform="translate(24 0) scale(-1 1)"><path d="M7 5L17 12L7 19Z" fill="currentColor"/><path d="M19 5V19" fill="none" stroke="currentColor" strokeWidth="2"/></g></svg></button>
        <button onClick={playPause} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚' : '▶'}</button>
        <button onClick={() => stepOnce(1)} disabled={index >= steps.length && !playing} aria-label="Next move" title="Next move"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5L17 12L7 19Z" fill="currentColor"/><path d="M19 5V19" fill="none" stroke="currentColor" strokeWidth="2"/></svg></button>
        <button onClick={() => seek(steps.length)} disabled={index >= steps.length && !playing} aria-label="Go to end">⏭</button>
      </div>
      <p className="reconstruction-position" aria-live="polite">Move {index} / {steps.length} · Time {reconstructionTimeLabel(solve, data.moves, rawIndex)}</p>
      <div className="reconstruction-settings"><label>Timing <select value={mode} onChange={event => { if (playing) seek(index); setMode(event.target.value); }}><option value="original" disabled={!data.hasTiming}>Original timing</option><option value="even">Even speed</option></select></label><label>Speed <select value={speed} onChange={event => { if (playing) seek(index); setSpeed(Number(event.target.value)); }}><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option></select></label></div>
      <p className="reconstruction-caption">Drag the cube to rotate the view. Stage boundaries and cases are an automatic CFOP interpretation. Pair boundaries are approximate without cube orientation tracking.{data.orientation.length > 0 && ' The initial rotation is inferred; it was not recorded.'}</p>
      {validEdits && data.stages.some((stage, stageIndex) => stage.kind === 'slot' && Object.hasOwn(edits, reconstructionStageKey(stage, stageIndex))) && <p className="reconstruction-caption">An older edit of the combined F2L section may put moves from several pairs in Pair 1. Review the individual pairs if needed.</p>}
      {steps.some(step => step.inferred) && <p className="reconstruction-caption">~ marks an inferred move or rotation. Fast opposite turns may appear as one slice with an implicit orientation change. The original recorded moves are preserved.</p>}
      <div className="reconstruction-stages" ref={stageList} aria-label="Reconstruction stages">{displayStages.map(stage => { const stageIndex = stage.indices[0]; return <div className="reconstruction-stage" key={`${stage.label}-${stageIndex}`}>
        <button className="reconstruction-stage-name" onClick={() => { const position = steps.findIndex(step => step.stageIndex >= stageIndex); seek(position < 0 ? steps.length : position); }}>{stage.label}{stageCase(stage) && <small>{stageCase(stage)}</small>}{catalogGroups.matchedStages?.has(stageIndex) && !Object.hasOwn(edits, reconstructionStageKey(stage, stageIndex)) && <small>Algorithm matched</small>}</button>
        <div className="reconstruction-moves">
          {stage.kind === 'cross' && data.orientation.map(rotation => <button key={rotation} className="reconstruction-orientation" onClick={() => seek(0)} title="Inferred setup rotation, already applied to the starting position" aria-label={`${rotation}, inferred starting orientation`}>{rotation}</button>)}
          {!steps.some(step => stage.indices.includes(step.stageIndex)) ? <span className="reconstruction-skip">Skip</span> : steps.map((group, stepNumber) => !stage.indices.includes(group.stageIndex) ? null : (() => { const current = index === stepNumber + 1; return <button key={stepNumber} className={`${current ? 'is-current' : ''}${group.rotation ? ' reconstruction-orientation' : ''}`} aria-label={`${group.label}, move ${stepNumber + 1}${group.inferred ? ', inferred move' : group.approximate ? ', approximate timing' : ''}`} title={group.source === 'catalog' && group.inferred ? 'Inferred by matching a catalog algorithm; cube rotations were not recorded' : group.source === 'orientation' ? 'Move notation adjusted for an inferred or edited rotation' : group.inferred ? 'Inferred from near-simultaneous opposite face turns' : group.approximate ? 'Timing unavailable or approximate' : undefined} aria-current={current ? 'step' : undefined} onClick={() => seek(stepNumber + 1)}>{group.label}{(group.approximate || group.inferred) && <sup>~</sup>}</button>; })())}
        </div>
        {onUpdate && <button className="reconstruction-edit-button" aria-label={`Edit ${stage.label} moves`} onClick={() => openEditor(stage)}>Edit</button>}
        {editing?.stageIndex === stageIndex && <div className="reconstruction-editor"><label>Moves for {stage.label}<textarea value={draft} onChange={event => setDraft(event.target.value)} rows="3" spellCheck="false" /></label><p>{stage.kind === 'slot' ? 'Add x/y/z and M/E/S manually where needed; they are not detected automatically in F2L.' : 'Add x/y/z where needed; saving replaces inferred moves in this stage.'} Original recording and statistics stay unchanged.</p>{editError && <p role="alert">{editError}</p>}<div><button disabled={saving} onClick={() => saveEdit(false)}>Save</button>{editing.keys.some(key => Object.hasOwn(edits, key)) && <button disabled={saving} onClick={() => saveEdit(true)}>Restore original</button>}<button disabled={saving} onClick={() => { setEditing(null); setEditError(''); }}>Cancel</button></div></div>}
      </div>; })}</div>
    </>}
  </section>;
}
