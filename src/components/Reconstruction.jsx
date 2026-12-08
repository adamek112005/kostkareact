import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildReconstruction, groupStageMoves, replayInterval } from '../domain/reconstruction.js';
import { formatSolveTime } from '../domain/statistics.js';

const Cube3D = lazy(() => import('./Cube3D.jsx'));

export default function Reconstruction({ solve, texture = 'cubert' }) {
  const data = useMemo(() => buildReconstruction(solve), [solve]);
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
    setIndex(Math.max(0, Math.min(data.moves.length, next)));
    setCubeVersion(value => value + 1);
  }, [data.moves.length]);
  const onComplete = useCallback(() => {
    if (!inFlight.current) return;
    inFlight.current = false;
    setIndex(value => Math.min(data.moves.length, value + 1));
  }, [data.moves.length]);
  useEffect(() => {
    if (!playing || !cubeReady || inFlight.current) return undefined;
    if (index >= data.moves.length) { setPlaying(false); return undefined; }
    const interval = replayInterval(data.moves, index, mode, speed);
    const animationTime = Math.max(16, Math.min(220 / speed, interval));
    const currentGeneration = generation.current;
    setDuration(animationTime);
    const timeout = setTimeout(() => {
      if (currentGeneration !== generation.current || !subscriber.current) return;
      inFlight.current = true;
      subscriber.current({ move: data.moves[index].m, before: data.states[index], after: data.states[index + 1] });
    }, Math.max(0, interval - animationTime));
    return () => clearTimeout(timeout);
  }, [playing, cubeReady, index, mode, speed, data]);
  const playPause = () => {
    if (playing) { seek(index); return; }
    if (index >= data.moves.length) { setCubeReady(false); setIndex(0); setCubeVersion(value => value + 1); }
    setPlaying(true);
  };
  const currentTime = index === 0 ? 0 : data.moves[index - 1]?.t;
  const approximateTime = index > 0 && (solve.timingApproximate || data.moves[index - 1]?.approximate);
  return <section className="reconstruction">
    <p className="reconstruction-intro">{formatSolveTime(solve)} · Scramble: <code>{solve.scramble || '—'}</code></p>
    {data.error && <p className="reconstruction-warning">{data.error}</p>}
    {data.warnings?.map(warning => <p className="reconstruction-warning" key={warning}>{warning}</p>)}
    {data.moves.length > 0 && <>
      <Suspense fallback={<p>Loading cube…</p>}><Cube3D key={cubeVersion} facelets={data.states[index]} subscribeMoves={subscribe} texture={texture} replay replayDuration={duration} onTurnComplete={onComplete} initialRotation={camera.current} onViewRotationChange={value => { camera.current = value; }} /></Suspense>
      <div className="reconstruction-controls" aria-label="Playback controls">
        <button onClick={() => seek(0)} disabled={index === 0 && !playing} aria-label="Go to start">⏮</button>
        <button onClick={() => seek(index - 1)} disabled={index === 0 && !playing} aria-label="Previous move">◀</button>
        <button onClick={playPause} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚' : '▶'}</button>
        <button onClick={() => seek(index + 1)} disabled={index >= data.moves.length && !playing} aria-label="Next move">▶|</button>
        <button onClick={() => seek(data.moves.length)} disabled={index >= data.moves.length && !playing} aria-label="Go to end">⏭</button>
      </div>
      <p className="reconstruction-position" aria-live="polite">Move {index} / {data.moves.length} · Time {Number.isFinite(currentTime) ? `${approximateTime ? '~' : ''}${(currentTime / 1000).toFixed(2)}s` : '—'}</p>
      <div className="reconstruction-settings"><label>Timing <select value={mode} onChange={event => { if (playing) seek(index); setMode(event.target.value); }}><option value="original" disabled={!data.hasTiming}>Original timing</option><option value="even">Even speed</option></select></label><label>Speed <select value={speed} onChange={event => { if (playing) seek(index); setSpeed(Number(event.target.value)); }}><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option></select></label></div>
      <p className="reconstruction-caption">Drag the cube to rotate the view. Stage boundaries are an automatic CFOP interpretation.</p>
      <div className="reconstruction-stages">{data.stages.map((stage, stageIndex) => <div className="reconstruction-stage" key={`${stage.label}-${stageIndex}`}><button className="reconstruction-stage-name" onClick={() => seek(stage.start)}>{stage.label}</button><div className="reconstruction-moves">{stage.start === stage.end ? <span className="reconstruction-skip">Skip</span> : groupStageMoves(data.moves, stage.start, stage.end).map(group => { const current = index > group.start && index <= group.end; return <button key={group.start} className={current ? 'is-current' : ''} aria-label={`${group.label}, moves ${group.start + 1}–${group.end}${group.approximate ? ', approximate timing' : ''}`} title={group.approximate ? 'Timing unavailable or approximate' : undefined} aria-current={current ? 'step' : undefined} onClick={() => seek(group.end)}>{group.label}{group.approximate && <sup>~</sup>}</button>; })}</div></div>)}</div>
    </>}
  </section>;
}
