import { lazy, memo, Suspense, useEffect, useMemo, useState } from 'react';
import { OLL_CASES, PLL_CASES, F2L_CASES, F2L_GROUPS } from '../domain/algorithms.js';
import { RECOMMENDED_ALGORITHMS, F2L_CASE_SETUPS, ADVANCED_F2L_CASES } from '../domain/recommendedAlgorithms.js';
import { SPEEDCUBEDB_CASES } from '../domain/speedcubedbCases.js';
import { getF2lCaseFacelets } from '../domain/diagrams.js';
import CaseImage from './CaseImage.jsx';
import { getCaseCache, loadCaseCache, cachedCases, caseSignature, compactCaseEntries, analyzeCases, saveCaseEntries } from '../domain/caseCache.js';
import { createAdvancedCaseCounter, createUsageMatcher } from '../domain/algorithmUsage.js';
import { statisticsCache } from '../domain/statisticsCache.js';

function recommendedCases(set, cases) {
  return cases.map(item => {
    const choices = RECOMMENDED_ALGORITHMS[set][item.id] || [];
    return choices.length ? { ...item, diagramAlg: item.algs[0], algs: choices.map(choice => choice.alg), usage: choices.map(choice => choice.count), ...(set === 'F2L' ? { setup: F2L_CASE_SETUPS[item.id] } : {}) } : item;
  });
}
const sets = {
  OLL: recommendedCases('OLL', OLL_CASES),
  PLL: recommendedCases('PLL', PLL_CASES),
  F2L: recommendedCases('F2L', F2L_CASES),
};
const allCases = { ...sets, F2L: [...sets.F2L, ...SPEEDCUBEDB_CASES, ...ADVANCED_F2L_CASES] };
const Cube3D = lazy(() => import('./Cube3D.jsx'));
const noMoves = () => () => {};
const advancedGroups = ['Trapped Corner', 'Trapped Edge', 'Both Pieces Trapped'];
const F2L_STATISTICS_ENABLED = false;
let advancedCaseCounter;

function containsCase(solve, set, item) {
  const cases = solve.cases;
  if (!cases || solve.dnf) return false;
  if (set === 'F2L') return Array.isArray(cases.f) && cases.f.some(entry => item.speedcubedb || entry?.[0] === (item.advanced ? 'other' : item.id));
  return (set === 'OLL' ? cases.o : cases.p)?.[0] === item.id;
}

function cachedSolves(solves, cache) {
  return solves.flatMap(solve => {
    if (solve.cases || solve.dnf) return [solve];
    const cases = cachedCases(cache, solve);
    return cases ? [{ ...solve, cases }] : [];
  });
}

function computeStats(solves) {
  const maps = { OLL: new Map(), PLL: new Map(), F2L: new Map() };
  function add(set, entry) {
    if (!Array.isArray(entry)) return;
    const [id, ms, turns] = entry;
    if (id == null || id === 'skip') return;
    const stats = maps[set].get(id) || { count: 0, totalMs: 0, bestMs: Infinity, turns: 0 };
    stats.count++; stats.totalMs += Number(ms) || 0; stats.turns += Number(turns) || 0;
    if (ms > 0) stats.bestMs = Math.min(stats.bestMs, ms);
    maps[set].set(id, stats);
  }
  for (const solve of solves) {
    if (solve.dnf || !solve.cases) continue;
    add('OLL', solve.cases.o); add('PLL', solve.cases.p);
    if (F2L_STATISTICS_ENABLED) for (const entry of solve.cases.f || []) add('F2L', entry);
  }
  return maps;
}

function Algorithms({ solves, onClose, initialSet = null }) {
  const [set, setSet] = useState(initialSet);
  const [selected, setSelected] = useState(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [analysed, setAnalysed] = useState(() => cachedSolves(solves, getCaseCache()));
  const [algorithmCounts, setAlgorithmCounts] = useState(null);
  const [advancedCounts, setAdvancedCounts] = useState(null);
  useEffect(() => {
    let active = true;
    let offset = 0;
    let timer;
    let compactTimer;
    let compactOffset = 0;
    const cache = getCaseCache();
    let output = [];
    let pending = [];
    function compactBatch() {
      if (!active) return;
      const end = Math.min(compactOffset + 50, solves.length);
      const entries = compactCaseEntries(cache, solves.slice(compactOffset, end));
      compactOffset = end;
      if (entries.length) void saveCaseEntries(entries);
      if (compactOffset < solves.length) compactTimer = setTimeout(compactBatch, 0);
    }
    function processBatch() {
      const end = Math.min(offset + 20, pending.length);
      const entries = [];
      for (; offset < end; offset++) {
        const solve = pending[offset];
        try {
          const cases = analyzeCases(solve);
          const entry = { signature: caseSignature(solve), cases };
          cache.set(String(solve.id), entry);
          entries.push([String(solve.id), entry]);
          output.push({ ...solve, cases });
        }
        catch { output.push(solve); }
      }
      if (!active) return;
      // Avoid rescanning the growing history and rerendering on every small batch.
      if (offset === pending.length || offset % 200 === 0) setAnalysed(output.slice());
      if (entries.length) void saveCaseEntries(entries);
      if (offset < pending.length) timer = setTimeout(processBatch, 0);
    }
    loadCaseCache().then(() => {
      if (!active) return;
      output = cachedSolves(solves, cache);
      pending = solves.filter(solve => !solve.cases && !solve.dnf && !cachedCases(cache, solve));
      setAnalysed(output);
      compactTimer = setTimeout(compactBatch, 0);
      if (pending.length) processBatch();
    });
    return () => { active = false; clearTimeout(timer); clearTimeout(compactTimer); };
  }, [solves]);
  const stats = useMemo(() => computeStats(analysed), [analysed]);
  useEffect(() => {
    if (!F2L_STATISTICS_ENABLED || set !== 'F2L' || !advancedOpen) return undefined;
    setAdvancedCounts(null);
    let active = true;
    let timer;
    let offset = 0;
    const counts = new Map();
    const snapshotInput = [solves, [...SPEEDCUBEDB_CASES, ...ADVANCED_F2L_CASES].map(item => [item.id, item.setup, item.speedcubedb])];
    advancedCaseCounter ||= createAdvancedCaseCounter([...SPEEDCUBEDB_CASES, ...ADVANCED_F2L_CASES]);
    async function processBatch() {
      const end = Math.min(offset + 10, solves.length);
      for (; offset < end; offset++) {
        try {
          const stages = await statisticsCache.usageStages(solves[offset]);
          if (!active) return;
          for (const [id, amount] of advancedCaseCounter(stages)) counts.set(id, (counts.get(id) || 0) + amount);
        } catch { /* Skip results without a reliable reconstruction. */ }
      }
      if (!active) return;
      if (offset < solves.length) timer = setTimeout(processBatch, 0);
      else {
        setAdvancedCounts(counts);
        void statisticsCache.writeDerived('advanced-cases', snapshotInput, [...counts]);
      }
    }
    statisticsCache.readDerived('advanced-cases', snapshotInput).then(result => {
      if (!active) return;
      if (result.hit) setAdvancedCounts(new Map(result.value));
      else timer = setTimeout(processBatch, 0);
    });
    return () => { active = false; clearTimeout(timer); };
  }, [set, advancedOpen, solves]);
  useEffect(() => {
    setAlgorithmCounts(null);
    if (!selected || (set === 'F2L' && !F2L_STATISTICS_ENABLED) || analysed.length < solves.length) return undefined;
    let active = true;
    let timer;
    let offset = 0;
    const counts = selected.algs.map(() => 0);
    const match = createUsageMatcher(set, selected);
    const cacheKey = `algorithm-counts:${set}:${selected.id}`;
    const snapshotInput = [analysed, selected];
    async function processBatch() {
      const end = Math.min(offset + 20, analysed.length);
      for (; offset < end; offset++) {
        const solve = analysed[offset];
        if (!containsCase(solve, set, selected)) continue;
        try {
          const stages = await statisticsCache.usageStages(solve);
          if (!active) return;
          const found = match(stages);
          found.forEach((value, index) => { counts[index] += value; });
        } catch { /* An incomplete solve cannot produce a reliable match. */ }
      }
      if (!active) return;
      if (offset < analysed.length) timer = setTimeout(processBatch, 0);
      else {
        setAlgorithmCounts({ set, id: selected.id, values: counts, shared: match.shared });
        void statisticsCache.writeDerived(cacheKey, snapshotInput, counts);
      }
    }
    statisticsCache.readDerived(cacheKey, snapshotInput).then(result => {
      if (!active) return;
      if (result.hit) setAlgorithmCounts({ set, id: selected.id, values: result.value, shared: match.shared });
      else timer = setTimeout(processBatch, 0);
    });
    return () => { active = false; clearTimeout(timer); };
  }, [analysed, solves.length, selected, set]);
  const otherCase = { id: 'other', name: 'A piece started outside the top layer or target slot', algs: [] };
  useEffect(() => {
    function onBack(event) {
      const location = event.state?.algorithms;
      if (!location) { onClose(); return; }
      setSet(location.set || null);
      setAdvancedOpen(Boolean(location.advanced));
      setSelected(location.id == null ? null : location.set === 'F2L' && location.id === 'other' ? otherCase : allCases[location.set]?.find(item => item.id === location.id) || null);
    }
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, [onClose]);
  function openSet(name) { history.pushState({ screen: 'statistics', algorithms: { set: name } }, ''); setSet(name); setAdvancedOpen(false); }
  function switchF2lTab(advanced) {
    if (advanced === advancedOpen) return;
    history.replaceState({ ...history.state, screen: 'statistics', algorithms: { set: 'F2L', advanced } }, '');
    setAdvancedOpen(advanced);
  }
  function openCase(item) { history.pushState({ screen: 'statistics', algorithms: { set, id: item.id, advanced: advancedOpen } }, ''); setSelected(item); }
  const count = item => stats[set].get(item.id)?.count || 0;
  const cards = items => <div className="algorithm-grid">{items.map(item => <button className="algorithm-case" key={item.id} onClick={() => openCase(item)}><CaseImage set={set} item={item} /><span>{item.advanced ? item.name : `${set} ${item.id}`}</span>{set !== 'F2L' && <small>{item.advanced && !advancedCounts ? '…' : `x ${item.advanced ? advancedCounts.get(item.id) || 0 : count(item)}`}</small>}</button>)}</div>;
  const selectedStats = selected && stats[set].get(selected.id);
  return <section className="card">
    <div className="section-heading"><h2>{selected ? selected.advanced ? selected.name : `${set} ${selected.id}` : advancedOpen ? 'Advanced F2L' : set || 'Algorithms'}</h2><button onClick={() => history.back()}>Back</button></div>
    {set === 'F2L' && !selected && <div className="f2l-tabs" role="tablist" aria-label="F2L sets"><button type="button" role="tab" aria-selected={!advancedOpen} onClick={() => switchF2lTab(false)}>Basic F2L</button><button type="button" role="tab" aria-selected={advancedOpen} onClick={() => switchF2lTab(true)}>Advanced F2L</button></div>}
    {set === 'F2L' && <p>F2L statistics are unavailable until cube orientation is tracked.</p>}
    {analysed.length < solves.length && <p>Analyzing solves: {analysed.length}/{solves.length}</p>}
    {!set && <div className="algorithm-sets">{Object.keys(sets).map(name => <button key={name} onClick={() => openSet(name)}>{name} ({sets[name].length})</button>)}</div>}
    {set && !selected && (set === 'F2L' ? advancedOpen ? <>{advancedGroups.map(group => <div key={group}><h3>{group}</h3>{cards(SPEEDCUBEDB_CASES.filter(item => item.group === group))}</div>)}</> : <>{F2L_GROUPS.map(group => <div key={group}><h3>{group}</h3>{cards(sets.F2L.filter(item => item.group === group))}</div>)}</> : cards(sets[set]))}
    {selected && <>{selected.advanced ? <div className="advanced-case-preview"><Suspense fallback={<p>Loading cube…</p>}><Cube3D key={selected.id} facelets={getF2lCaseFacelets(selected)} subscribeMoves={noMoves} texture="flat" /></Suspense><p>Drag to rotate</p></div> : <CaseImage key={`${set}-${selected.id}`} set={set} item={selected} />}{!selected.advanced && selected.name && <h3>{selected.name}</h3>}{selected.speedcubedb && <p>{selected.group}</p>}<ul className="algorithm-list">{selected.algs.map((alg, index) => <li key={`${alg}-${index}`}><div>{index === 0 && selected.usage?.[0] > 0 && <span className="algorithm-best">Best</span>}<code>{alg}</code></div>{set !== 'F2L' && <span className="algorithm-count" aria-label="Recognized uses">{algorithmCounts?.set === set && algorithmCounts.id === selected.id ? `${algorithmCounts.shared[index] ? '≈' : '×'} ${algorithmCounts.values[index]}` : '…'}</span>}</li>)}</ul>{selected.generated && <p className="algorithm-count-note">The first solution is generated by reversing the case setup.</p>}{set !== 'F2L' && <>{selected.algs.length > 0 && <p className="algorithm-count-note">Recognized in completed solves. ≈ means variants share a count because cube rotations aren't recorded.</p>}<p>Seen: {selectedStats?.count || 0}</p><p>Average: {selectedStats?.count ? `${(selectedStats.totalMs / selectedStats.count / 1000).toFixed(2)}s` : '—'} · Best: {Number.isFinite(selectedStats?.bestMs) ? `${(selectedStats.bestMs / 1000).toFixed(2)}s` : '—'} · TPS: {selectedStats?.totalMs ? (selectedStats.turns * 1000 / selectedStats.totalMs).toFixed(2) : '—'}</p></>}{selected.advanced && <p>Other F2L slots may be affected.</p>}</>}
  </section>;
}

export default memo(Algorithms);
