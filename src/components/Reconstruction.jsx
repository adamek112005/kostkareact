import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildReconstruction, createReplaySteps, groupStageMoves, reconstructionTimeLabel, replayStepInterval } from '../domain/reconstruction.js';
import { formatSolveTime } from '../domain/statistics.js';
import { catalogInterpretations } from '../domain/reconstructionCatalog.js';

const Cube3D = lazy(() => import('./Cube3D.jsx'));

function stageCase(stage) {
  if (stage.kind === 'cross') return stage.chip || null;
  if (stage.caseId === 'skip') return 'Skip';
  if (stage.caseId == null || stage.caseId === 'other') return null;
  if (stage.kind === 'slot') return `F2L ${stage.caseId}`;
  if (stage.kind === 'oll') return `OLL ${stage.caseId}`;
  if (stage.kind === 'pll') return `PLL ${stage.caseId}`;
  return null;
}

export default function Reconstruction({ solve, texture = 'cubert' }) {
  const data = useMemo(() => buildReconstruction(solve), [solve]);
  const inferSlices = !data.partialTiming;
  const catalogGroups = useMemo(() => catalogInterpretations(data.moves, data.stages, { allowTimedSlices: inferSlices, states: data.states }), [data, inferSlices]);
  const steps = useMemo(() => createReplaySteps(data.moves, data.stages, { inferSlices, catalogGroups }), [data, inferSlices, catalogGroups]);
  const stepByStart = useMemo(() => new Map(steps.map((step, position) => [step.start, position])), [steps]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [mode, setMode] = useState(data.hasTiming ? 'original' : 'even');
  const [speed, setSpeed] = useState(1);
  const [cubeVersion, setCubeVersion] = useState(0);
  const [cubeReady, setCubeReady] = useState(false);
  const [duration, setDuration] = useState(220);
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
    inFlight.current = false;
    setPlaying(false);
    setCubeReady(false);
    setIndex(Math.max(0, Math.min(steps.length, next)));
    setCubeVersion(value => value + 1);
  }, [steps.length]);
  const onComplete = useCallback(() => {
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
    setDuration(animationTime);
    const timeout = setTimeout(() => {
      if (currentGeneration !== generation.current || !subscriber.current) return;
      inFlight.current = true;
      const step = steps[index];
      subscriber.current({ move: step.label, physicalMoves: step.physicalMoves, before: data.states[step.start], after: data.states[step.end] });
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
    if (index >= steps.length) { setCubeReady(false); setIndex(0); setCubeVersion(value => value + 1); }
    setPlaying(true);
  };
  return <section className="reconstruction">
    <p className="reconstruction-intro">{formatSolveTime(solve)} · Scramble: <code>{solve.scramble || '—'}</code></p>
    {data.error && <p className="reconstruction-warning">{data.error}</p>}
    {data.warnings?.map(warning => <p className="reconstruction-warning" key={warning}>{warning}</p>)}
    {data.moves.length > 0 && <>
      <Suspense fallback={<p>Loading cube…</p>}><Cube3D key={cubeVersion} facelets={data.states[rawIndex]} subscribeMoves={subscribe} texture={texture} replay replayDuration={duration} onTurnComplete={onComplete} initialRotation={camera.current} onViewRotationChange={value => { camera.current = value; }} /></Suspense>
      <div className="reconstruction-controls" aria-label="Playback controls">
        <button onClick={() => seek(0)} disabled={index === 0 && !playing} aria-label="Go to start">⏮</button>
        <button onClick={() => seek(index - 1)} disabled={index === 0 && !playing} aria-label="Previous move" title="Previous move"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><g transform="translate(24 0) scale(-1 1)"><path d="M7 5L17 12L7 19Z" fill="currentColor"/><path d="M19 5V19" fill="none" stroke="currentColor" strokeWidth="2"/></g></svg></button>
        <button onClick={playPause} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚' : '▶'}</button>
        <button onClick={() => seek(index + 1)} disabled={index >= steps.length && !playing} aria-label="Next move" title="Next move"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5L17 12L7 19Z" fill="currentColor"/><path d="M19 5V19" fill="none" stroke="currentColor" strokeWidth="2"/></svg></button>
        <button onClick={() => seek(steps.length)} disabled={index >= steps.length && !playing} aria-label="Go to end">⏭</button>
      </div>
      <p className="reconstruction-position" aria-live="polite">Move {index} / {steps.length} · Time {reconstructionTimeLabel(solve, data.moves, rawIndex)}</p>
      <div className="reconstruction-settings"><label>Timing <select value={mode} onChange={event => { if (playing) seek(index); setMode(event.target.value); }}><option value="original" disabled={!data.hasTiming}>Original timing</option><option value="even">Even speed</option></select></label><label>Speed <select value={speed} onChange={event => { if (playing) seek(index); setSpeed(Number(event.target.value)); }}><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option></select></label></div>
      <p className="reconstruction-caption">Drag the cube to rotate the view. Stage boundaries and cases are an automatic CFOP interpretation.{data.orientation.length > 0 && ' The initial rotation is inferred; it was not recorded.'}</p>
      {steps.some(step => step.inferred) && <p className="reconstruction-caption">~ marks an inferred move. Catalog matches and near-simultaneous face turns can be ambiguous because cube rotations are not recorded; the original moves are preserved.</p>}
      <div className="reconstruction-stages" ref={stageList} aria-label="Reconstruction stages">{data.stages.map((stage, stageIndex) => <div className="reconstruction-stage" key={`${stage.label}-${stageIndex}`}>
        <button className="reconstruction-stage-name" onClick={() => seek(steps.filter(step => step.end <= stage.start).length)}>{stage.label}{stageCase(stage) && <small>{stageCase(stage)}</small>}</button>
        <div className="reconstruction-moves">
          {stage.kind === 'cross' && data.orientation.map(rotation => <button key={rotation} className="reconstruction-orientation" onClick={() => seek(0)} title="Inferred setup rotation, already applied to the starting position" aria-label={`${rotation}, inferred starting orientation`}>{rotation}</button>)}
          {stage.start === stage.end ? <span className="reconstruction-skip">Skip</span> : groupStageMoves(data.moves, stage.start, stage.end, { inferSlices, catalogGroups }).map(group => { const stepNumber = stepByStart.get(group.start); const current = index === stepNumber + 1; return <button key={group.start} className={current ? 'is-current' : ''} aria-label={`${group.label}, move ${stepNumber + 1}${group.inferred ? ', inferred move' : group.approximate ? ', approximate timing' : ''}`} title={group.source === 'catalog' ? 'Inferred by matching a catalog algorithm; cube rotations were not recorded' : group.inferred ? 'Inferred from opposite face turns 1 ms apart' : group.approximate ? 'Timing unavailable or approximate' : undefined} aria-current={current ? 'step' : undefined} onClick={() => seek(stepNumber + 1)}>{group.label}{(group.approximate || group.inferred) && <sup>~</sup>}</button>; })}
        </div>
      </div>)}</div>
    </>}
  </section>;
}
