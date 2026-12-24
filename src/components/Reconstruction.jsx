import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildReconstruction, reconstructionDisplayStages, reconstructionTimeLabel, replayStepInterval } from '../domain/reconstruction.js';
import { replayEvent } from '../domain/cubeAnimation.js';
import { formatSolveTime } from '../domain/statistics.js';
import { useAlgorithmPreferences } from './AlgorithmPreferences.jsx';
import { catalogInterpretations } from '../domain/reconstructionCatalog.js';
import { buildEditedTimeline, parseEditedMoves, reconstructionSource, reconstructionStageKey, reconstructionStageEdits } from '../domain/reconstructionEdits.js';
import { copyText } from '../services/nativeUtilities.js';
import { reconstructionCopyText } from '../domain/reconstructionCopy.js';

import MoveKeyboard from './MoveKeyboard.jsx';
import Modal from './Modal.jsx';
import { colorFor } from '../domain/stageColors.js';
import { preparePhaseBreakdown } from '../domain/phaseBreakdown.js';
import './reconstruction.css';

function ReplayIcon({ path, solid }) {
  return <svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true"
    fill={solid ? 'currentColor' : 'none'} stroke={solid ? 'none' : 'currentColor'}
    strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>;
}

function StageTime({ stage, phases, data, edited }) {
  if (!data.hasTiming || stage.end === stage.start) return null;
  const i = phases.findIndex(p => p.kind === stage.kind && p.moveStart === stage.start && p.moveEnd === stage.end);
  if (i < 0 || data.moves[stage.end - 1]?.t == null || (stage.start && data.moves[stage.start - 1]?.t == null)) return null;
  // Pair boundaries are available for replay even when pair statistics are off.
  const ms = stage.kind === 'slot' ? phases[i].cum - phases[i - 1]?.cum : phases[i].time;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return <small>{(edited || data.partialTiming) && '~'}{(ms / 1000).toFixed(2)}s</small>;
}

const previewSubscribe = () => () => {};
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
  const { preferences } = useAlgorithmPreferences();
  const catalogGroups = useMemo(() => catalogInterpretations(data.moves, data.stages, { allowTimedSlices: inferSlices, states: data.states, preferences }), [data, inferSlices, preferences]);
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
  // Match stage indices on the final timeline, after grouping turns and applying edits.
  const [clip] = useState(() => {
    const indices = data.stages.flatMap((stage, i) => {
      const match = typeof initialStage === 'string' ? stage.kind === initialStage
        : initialStage?.kind === 'fullF2l' ? stage.kind === 'slot'
        : stage.kind === initialStage?.kind && stage.start === initialStage?.moveStart;
      return match && stage.end > stage.start ? [i] : [];
    });
    const start = steps.findIndex(step => indices.includes(step.stageIndex));
    const end = steps.findLastIndex(step => indices.includes(step.stageIndex));
    return { start: Math.max(0, start), stop: end >= 0 && typeof initialStage === 'object' && initialStage ? end + 1 : null };
  });
  const [index, setIndex] = useState(clip.start);
  const stopAt = useRef(clip.stop);
  const [playing, setPlaying] = useState(clip.stop !== null);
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
    stopAt.current = null;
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
    if (index >= steps.length || index === stopAt.current) { stopAt.current = null; setPlaying(false); return undefined; }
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
    if (!list || editing) return;
    if (index === 0) { list.scrollTo({ top: 0, behavior: 'auto' }); return; }
    const active = list.querySelector('[aria-current="step"]');
    if (!active) return;
    const bounds = list.getBoundingClientRect();
    const target = active.getBoundingClientRect();
    const offset = target.top < bounds.top ? target.top - bounds.top : target.bottom > bounds.bottom ? target.bottom - bounds.bottom : 0;
    if (offset) list.scrollBy({ top: offset + (offset > 0 ? 8 : -8), behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [index, editing]);
  const playPause = () => {
    if (playing) { seek(index); return; }
    if (index >= steps.length || stepping.current) seek(index >= steps.length ? 0 : index);
    setPlaying(true);
  };
  function openEditor(stage) {
    const stageIndex = stage.indices[0];
    const keys = stage.indices.map(index => reconstructionStageKey(data.stages[index], index));
    setEditing({ stage, key: keys[0], keys, stageIndex });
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
  const closeEditor = useCallback(() => {
    if (!saving) { setEditing(null); setEditError(''); }
  }, [saving]);
  const preview = useMemo(() => {
    if (!editing) return null;
    try {
      const proposed = { ...edits, [editing.key]:draft };
      editing.keys.slice(1).forEach(key => { proposed[key] = ''; });
      const timeline = buildEditedTimeline(data, catalogGroups, proposed, inferSlices);
      const last = timeline.steps.findLast(step => step.stageIndex <= editing.stageIndex);
      return { facelets:last?.after || data.states[0] };
    } catch (error) { return { error:error.message }; }
  }, [editing,draft,data,catalogGroups,edits,inferSlices]);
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
  const [copyOpen, setCopyOpen] = useState(false);
  const closeCopy = useCallback(() => setCopyOpen(false), []);
  const [scrambleOpen, setScrambleOpen] = useState(false);
  const [elapsed, total] = reconstructionTimeLabel(solve, data.moves, rawIndex).split(' / ');
  const currentStage = steps[Math.max(0, index - 1)]?.stageIndex;
  const phases = useMemo(() => preparePhaseBreakdown(data.rawAnalysis, solve, data.moves)?.steps ?? [], [solve, data]);
  const hasMoves = data.moves.length > 0;
  const toggleScramble = () => {
    setScrambleOpen(!scrambleOpen);
    if (!scrambleOpen) stageList.current?.scrollTo({ top: 0 });
  };
  return <section className="reconstruction">
    <button className="replay-copy" aria-label="Copy reconstruction" aria-haspopup="dialog" onClick={() => { setCopyMessage(''); setCopyOpen(true); }}>
      <ReplayIcon path="M9 8H21V21H9Z M5 16H3V3H15V5"/>
    </button>
    {editing && <Modal title="Edit moves" className="move-dialog" onClose={closeEditor}>
      <div className="mk-stage">
        <i style={{ background:colorFor(editing.stage,editing.stageIndex+1) }}/>
        <strong>{editing.stage.label}</strong> {stageCase(editing.stage)}
        {editing.keys.some(key => Object.hasOwn(edits,key)) &&
          <button disabled={saving} onClick={() => saveEdit(true)}>Restore original</button>}
      </div>
      <fieldset disabled={saving}>
        <MoveKeyboard extended value={draft} onChange={text => { setDraft(text); setEditError(''); }}>
          <div className="mk-preview">
            {preview.facelets && <Suspense fallback={null}><Cube3D facelets={preview.facelets}
              subscribeMoves={previewSubscribe} texture={texture} /></Suspense>}
          </div>
        </MoveKeyboard>
        {editError || preview.error ? <p role="alert">{editError || preview.error}</p>
          : <small>Original recording and statistics stay unchanged.</small>}
        <div className="disconnect-actions">
          <button onClick={closeEditor}>Cancel</button>
          <button disabled={!!preview.error} onClick={() => saveEdit(false)}>Save moves</button>
        </div>
      </fieldset>
    </Modal>}
    {copyOpen && <Modal title="Copy reconstruction" className="replay-copy-panel" onClose={closeCopy}>
      {['scramble','moves','all'].map(key => <button key={key} disabled={!copyContent[key]}
        onClick={() => copyReconstruction(copyContent[key], key === 'all' ? 'Reconstruction' : key === 'moves' ? 'Moves' : 'Scramble')}>Copy {key}</button>)}
      <span role="status">{copyMessage}</span>
    </Modal>}
    {hasMoves && <div className="replay-player">
      <div className="replay-meta">
        <b>{displayStages[currentStage]?.label || 'Replay'}</b>
        <span>Move <strong>{index}</strong> / {steps.length}</span>
        <button aria-label="Reset cube view" title="Reset cube view" onClick={() => { camera.current = null; seek(index); }}>
          <ReplayIcon path="M3 9Q12 3 21 9Q24 14 15 15M18 11L14 15L18 19M3 9Q0 13 8 15"/>
        </button>
      </div>
      <Suspense fallback={<p>Loading cube…</p>}><Cube3D key={cubeVersion} facelets={steps[index - 1]?.after || data.states[0]} subscribeMoves={subscribe} texture={texture} replay onTurnComplete={onComplete} initialRotation={camera.current} onViewRotationChange={value => { camera.current = value; }} /></Suspense>
      <div className="replay-clock"><strong>{elapsed}</strong><span>{total}</span></div>
      <input className="replay-track" type="range" min="0" max={steps.length} value={index} disabled={!steps.length}
        aria-label="Replay position" aria-valuetext={`Move ${index} of ${steps.length}, ${elapsed}`}
        style={{ '--progress': (steps.length ? 100 * index / steps.length : 0) + '%' }}
        onChange={event => seek(Number(event.target.value))} />
      <div className="reconstruction-controls" role="group" aria-label="Playback controls">
        <button onClick={() => seek(0)} disabled={index === 0 && !playing} aria-label="Go to start"><ReplayIcon path="M5 5V19M19 5L9 12L19 19Z"/></button>
        <button onClick={() => stepOnce(-1)} disabled={index === 0 && !playing} aria-label="Previous move"><ReplayIcon path="M15 5L8 12L15 19"/></button>
        <button className="replay-play" disabled={!steps.length} onClick={playPause} aria-label={playing ? 'Pause' : 'Play'}>
          <ReplayIcon solid path={playing ? 'M6 4H10V20H6Z M14 4H18V20H14Z' : 'M6 4Q6 2 8 3L21 11Q22 12 21 13L8 21Q6 22 6 20Z'}/>
        </button>
        <button onClick={() => stepOnce(1)} disabled={index >= steps.length && !playing} aria-label="Next move"><ReplayIcon path="M9 5L16 12L9 19"/></button>
        <button onClick={() => seek(steps.length)} disabled={index >= steps.length && !playing} aria-label="Go to end"><ReplayIcon path="M19 5V19M5 5L15 12L5 19Z"/></button>
      </div>
      <div className="reconstruction-settings"><select aria-label="Timing" value={mode} onChange={event => { if (playing) seek(index); setMode(event.target.value); }}><option value="original" disabled={!data.hasTiming}>Original timing</option><option value="even">Even speed</option></select><select aria-label="Speed" value={speed} onChange={event => { if (playing) seek(index); setSpeed(Number(event.target.value)); }}><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option></select></div>
    </div>}
    {hasMoves && <div className="replay-heading"><h3>Stages</h3>
      <button aria-expanded={scrambleOpen} onClick={toggleScramble}>Scramble <ReplayIcon path="M6 9L12 15L18 9"/></button>
    </div>}
    <div className="reconstruction-stages" ref={stageList} aria-label="Reconstruction stages">
      {(!hasMoves || scrambleOpen) && <p className="reconstruction-intro">{formatSolveTime(solve)} · Scramble: <code>{solve.scramble || '—'}</code></p>}
      {data.error && <p className="reconstruction-warning">{data.error}</p>}
    {data.warnings?.map(warning => <p className="reconstruction-warning" key={warning}>{warning}</p>)}
    {saved && !validEdits && <p className="reconstruction-warning">Saved edits do not match these recorded moves and were not applied.</p>}
    {timeline.error && <p className="reconstruction-warning">{timeline.error}</p>}
    {timeline.omittedF2lMoves > 0 && <p className="reconstruction-warning">Middle-layer moves and rotations in F2L were omitted from playback. The resulting cube position may differ from the recording.</p>}
    {validEdits && <p className="reconstruction-warning">Edited replay only; recorded moves and solve statistics are unchanged. Stage timings are approximate.{!timeline.solved && ' This edited replay does not end with a solved cube.'}</p>}
      {hasMoves && <>
      {displayStages.map(stage => { const stageIndex = stage.indices[0]; return <div className="reconstruction-stage" data-active={currentStage === stageIndex} key={`${stage.label}-${stageIndex}`}>
        <button className="reconstruction-stage-name" onClick={() => { const position = steps.findIndex(step => step.stageIndex >= stageIndex); seek(position < 0 ? steps.length : position); }}>
          <i style={{ background: stage.kind ? colorFor(stage, stageIndex + 1) : 'var(--subtle)' }} />
          {stage.label}
          <StageTime stage={stage} phases={phases} data={data} edited={validEdits} />
          {stageCase(stage) && <small>{stageCase(stage)}</small>}{catalogGroups.matchedStages?.has(stageIndex) && !Object.hasOwn(edits, reconstructionStageKey(stage, stageIndex)) && <small>Algorithm matched</small>}</button>
        <div className="reconstruction-moves">
          {stage.kind === 'cross' && data.orientation.map(rotation => <button key={rotation} className="reconstruction-orientation" onClick={() => seek(0)} title="Inferred setup rotation, already applied to the starting position" aria-label={`${rotation}, inferred starting orientation`}>{rotation}</button>)}
          {!steps.some(step => stage.indices.includes(step.stageIndex)) ? <span className="reconstruction-skip">Skip</span> : steps.map((group, stepNumber) => !stage.indices.includes(group.stageIndex) ? null : (() => { const current = index === stepNumber + 1; return <button key={stepNumber} className={`${current ? 'is-current' : ''}${group.rotation ? ' reconstruction-orientation' : ''}`} aria-label={`${group.label}, move ${stepNumber + 1}${group.inferred ? ', inferred move' : group.approximate ? ', approximate timing' : ''}`} title={group.source === 'catalog' && group.inferred ? 'Inferred by matching a catalog algorithm; cube rotations were not recorded' : group.source === 'orientation' ? 'Move notation adjusted for an inferred or edited rotation' : group.inferred ? 'Inferred from near-simultaneous opposite face turns' : group.approximate ? 'Timing unavailable or approximate' : undefined} aria-current={current ? 'step' : undefined} onClick={() => seek(stepNumber + 1)}>{group.label}{(group.approximate || group.inferred) && <sup>~</sup>}</button>; })())}
        </div>
        {onUpdate && <button className="reconstruction-edit-button" aria-label={`Edit ${stage.label} moves`} onClick={() => openEditor(stage)}><ReplayIcon path="M4 16L16 4Q18 2 20 4T20 8L8 20L3 21Z M14 6L18 10"/></button>}
      </div>; })}
      <details className="replay-guide"><summary>About this replay</summary>
      <p className="reconstruction-caption">Drag the cube to rotate the view. Stage boundaries and cases are an automatic CFOP interpretation. Pair boundaries are approximate without cube orientation tracking.{data.orientation.length > 0 && ' The initial rotation is inferred; it was not recorded.'}</p>
      {validEdits && data.stages.some((stage, stageIndex) => stage.kind === 'slot' && Object.hasOwn(edits, reconstructionStageKey(stage, stageIndex))) && <p className="reconstruction-caption">An older edit of the combined F2L section may put moves from several pairs in Pair 1. Review the individual pairs if needed.</p>}
      {steps.some(step => step.inferred) && <p className="reconstruction-caption">~ marks an inferred move or rotation. Fast opposite turns may appear as one slice with an implicit orientation change. The original recorded moves are preserved.</p>}
      </details>
      </>}
    </div>
  </section>;
}
