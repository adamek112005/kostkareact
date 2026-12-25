import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import HomeIcon from './HomeIcon.jsx';
import CaseImage from './CaseImage.jsx';
import Modal from './Modal.jsx';
import { VariantControls, useAlgorithmPreferences } from './AlgorithmPreferences.jsx';
import { createUsageMatcher } from '../domain/algorithmUsage.js';
import { caseOccurrences, summarizeCaseAttempts } from '../domain/caseAnalysis.js';
import { STAGE_COLORS } from '../domain/stageColors.js';
import { statisticsCache } from '../domain/statisticsCache.js';
import { caseNotation } from '../domain/libraryCases.js';

const Reconstruction = lazy(() => import('./Reconstruction.jsx'));
const seconds = value => Number.isFinite(value) ? `${(value / 1000).toFixed(2)} s` : '—';
const number = value => Number.isFinite(value) ? Number(value.toFixed(2)).toString() : '—';

function useCaseAttempts(attempts, set, item, revision) {
  const [results, setResults] = useState(null);
  const { preferences } = useAlgorithmPreferences();
  const matcher = useMemo(() => createUsageMatcher(set, item, preferences), [set, item, preferences]);
  useEffect(() => {
    let active = true;
    let timer;
    let offset = 0;
    const data = [];
    const shared = [...matcher.shared];
    async function batch() {
      const current = attempts.slice(offset, offset + 12);
      const next = await Promise.all(current.map(async attempt => {
        try {
          const stages = await statisticsCache.usageStages(attempt.solve);
          const stage = stages?.find(entry => entry.set === set && String(entry.caseId) === String(item.id));
          return { ...attempt, replayable: Boolean(stage), timing: stage?.timing, matches: matcher(stage ? [stage] : []) };
        } catch { return attempt; }
      }));
      if (!active) return;
      for (const { matches } of next) {
        if (matches?.filter(Boolean).length > 1) matches.forEach((value, i) => { if (value) shared[i] = true; });
      }
      data.push(...next);
      offset += current.length;
      if (offset < attempts.length) timer = setTimeout(batch, 0);
      else setResults({ source: attempts, set, item, matcher, data, shared });
    }
    if (attempts.length) timer = setTimeout(batch, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [attempts, set, item, matcher, revision]);
  const ready = !attempts.length || (results?.source === attempts && results.matcher === matcher);
  return { ready, data: ready && attempts.length ? results.data : attempts, shared: ready && attempts.length ? results.shared : matcher.shared };
}

function CaseAlgorithms({ item, set, variants, shared, ready }) {
  const [expanded, setExpanded] = useState(false);
  const extraCount = Math.min(15, item.algs.length) - 5;
  const maxUses = Math.max(0, ...variants.map(variant => variant.count));
  const fastest = Math.min(Infinity, ...variants.filter(variant => variant.timed >= 3).map(variant => variant.median));
  return <section className="case-analysis-section">
    <header><h3>Algorithms</h3><span>{set === 'PLL' ? 'Median execution without final AUF' : 'Median execution'}</span></header>
    <ul className="case-analysis-algorithms">{item.algs.slice(0, expanded ? 15 : 5).map((alg, index) => {
      const variant = variants[index];
      return <li key={alg}>
        <div className="case-analysis-algorithm-meta">
          <div className="case-analysis-tags">
            {index === 0 && item.usage?.[0] > 0 && <span className="algorithm-best"><HomeIcon name="Crown" />Most popular</span>}
            {ready && maxUses > 0 && variant.count === maxUses && <span>Most used</span>}
            {ready && variant.timed >= 3 && variant.median === fastest && <span>Fastest</span>}
          </div>
          <span>{ready ? <><strong>{seconds(variant.median)}</strong> · {shared[index] && variant.count > 0 ? '≈ ' : ''}{variant.count} uses</> : 'Calculating…'}</span>
        </div>
        <code>{caseNotation(alg)}</code>
        <VariantControls set={set} item={item} alg={alg} index={index} />
      </li>;
    })}</ul>
    {extraCount > 0 && <button type="button" className="case-algorithms-expand"
      aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      {expanded ? 'Show less' : `Show more (${extraCount})`}
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>}
    {ready && variants.some((variant, index) => shared[index] && variant.count) && <p className="case-analysis-note">≈ Variants share matching solves when their recorded turns are identical.</p>}
  </section>;
}

function CaseAttempts({ attempts, summary, onReplay }) {
  const [limit, setLimit] = useState(3);
  const highlights = [summary.best, summary.slowest].filter(Boolean);
  const visible = [...new Set([...attempts.slice(0, limit), ...highlights])];
  if (!attempts.length) return null;
  return <section className="case-analysis-section">
    <header><h3>Attempts</h3><span>Stage time</span></header>
    <ul className="case-analysis-attempts">{visible.map(attempt => {
      const labels = [attempt === attempts[0] && 'Latest', attempt === summary.best && 'Best', attempt === summary.slowest && attempt !== summary.best && 'Slowest'].filter(Boolean);
      const details = <><span>#{attempt.number} {labels.length > 0 && <small>{labels.join(' · ')}</small>}</span><strong>{seconds(attempt.timing?.total)}</strong></>;
      return <li key={attempt.solve.id}>{attempt.replayable
        ? <button type="button" onClick={() => onReplay(attempt.solve)} aria-label={`Open reconstruction for solve ${attempt.number}`}>{details}<span aria-hidden="true">›</span></button>
        : <div>{details}<small>Replay unavailable</small></div>}</li>;
    })}</ul>
    {visible.length < attempts.length && <button type="button" onClick={() => setLimit(value => value + 20)}>Show more attempts</button>}
  </section>;
}

export default function AlgorithmCaseAnalysis({ solves, analysed, set, item, texture, onUpdateSolve, revision }) {
  const [replayId, setReplayId] = useState(() => history.state?.caseReplay ?? null);
  const closeReplay = useCallback(() => history.back(), []);
  useEffect(() => {
    const syncReplay = event => setReplayId(event.state?.caseReplay ?? null);
    window.addEventListener('popstate', syncReplay);
    return () => window.removeEventListener('popstate', syncReplay);
  }, []);
  function openReplay(solve) {
    history.pushState({ ...history.state, caseReplay: solve.id }, '');
    setReplayId(solve.id);
  }
  const { attempts, recognized } = useMemo(() => caseOccurrences(solves, analysed, set, item.id), [solves, analysed, set, item.id]);
  const { ready, data, shared } = useCaseAttempts(attempts, set, item, revision);
  const summary = useMemo(() => summarizeCaseAttempts(data, item.algs.length), [data, item.algs.length]);
  const replay = replayId == null ? null : solves.find(solve => solve.id === replayId);
  const title = set === 'PLL' ? (item.id === 'T' ? 'T-perm' : `PLL ${item.id}`) : `OLL ${item.id}`;
  return <div className="case-analysis" style={{ '--case-stage': STAGE_COLORS[set.toLowerCase()] }}>
    <div className="case-analysis-hero">
      <div className="case-analysis-diagram"><CaseImage set={set} item={item} /></div>
      <div>{(item.name && item.name !== item.id || item.id === 'T') && <p>{item.id === 'T' ? 'PLL T' : item.name}</p>}
        <h3>{title}</h3>
        <span>{attempts.length} {attempts.length === 1 ? 'occurrence' : 'occurrences'}{recognized > 0 && ` · ${(100 * attempts.length / recognized).toFixed(1)}% of recognized ${set} cases`}</span>
      </div>
    </div>
    {!ready && <p role="status" className="case-analysis-note">Analyzing saved attempts…</p>}
    {ready && !attempts.length && <p className="case-analysis-note">No recorded attempts for this case yet.</p>}
    {ready && attempts.length > 0 && <>
      {summary.timed > 0 && <dl className="case-analysis-metrics" aria-label="Median stage times">{[['Total time', summary.total], ['Recognition', summary.recognition], ['Execution', summary.execution]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{seconds(value)}</dd></div>)}</dl>}
      <dl className="case-analysis-facts">{[['Best', seconds(summary.best?.timing.total)], ['Median turns', number(summary.turns)], ['Median TPS', number(summary.tps)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <p className="case-analysis-note">{summary.timed ? `${summary.timed} of ${attempts.length} attempts with reliable timing${set === 'PLL' ? ' · Total includes final AUF' : ''}` : 'Reliable move timing is unavailable for these attempts.'}</p>
      <section className="case-analysis-section">
        <header><h3>Progress</h3>{summary.progress.length > 0 && <span>Previous 10 → Last 10</span>}</header>
        {summary.progress.length ? summary.progress.map(({ metric, previous, latest }) => <div className="case-analysis-trend" key={metric}>
          <span>{metric === 'recognition' ? 'Recognition' : 'Execution'}</span>
          <span>{seconds(previous)} → <strong>{seconds(latest)}</strong></span>
          <strong data-change={Math.sign(latest - previous)}>{latest === previous ? 'No change' : `${latest < previous ? '−' : '+'}${seconds(Math.abs(latest - previous))}`}</strong>
        </div>) : <p className="case-analysis-note">Available after 20 reliably timed attempts.</p>}
      </section>
    </>}
    <CaseAlgorithms item={item} set={set} variants={summary.variants} shared={shared} ready={ready} />
    {ready && <CaseAttempts attempts={data} summary={summary} onReplay={openReplay} />}
    {replay && <Modal title="Reconstruction" className="reconstruction-window" onClose={closeReplay}>
      <Suspense fallback={<p>Loading reconstruction…</p>}>
        <Reconstruction solve={replay} texture={texture} initialStage={set.toLowerCase()} onUpdate={onUpdateSolve ? change => onUpdateSolve(replay.id, change) : undefined} />
      </Suspense>
    </Modal>}
  </div>;
}
