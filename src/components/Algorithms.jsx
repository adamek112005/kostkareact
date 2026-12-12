import { memo, useEffect, useMemo, useState } from 'react';
import { OLL_CASES, PLL_CASES, F2L_CASES, F2L_GROUPS } from '../domain/algorithms.js';
import { RECOMMENDED_ALGORITHMS, F2L_CASE_SETUPS, ADVANCED_F2L_CASES } from '../domain/recommendedAlgorithms.js';
import CaseImage from './CaseImage.jsx';
import { getCaseCache, loadCaseCache, cachedCases, caseSignature, analyzeCases, saveCaseEntries } from '../domain/caseCache.js';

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
const allCases = { ...sets, F2L: [...sets.F2L, ...ADVANCED_F2L_CASES] };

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
    for (const entry of solve.cases.f || []) add('F2L', entry);
  }
  return maps;
}

function Algorithms({ solves, onClose, initialSet = null }) {
  const [set, setSet] = useState(initialSet);
  const [selected, setSelected] = useState(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [analysed, setAnalysed] = useState(() => cachedSolves(solves, getCaseCache()));
  useEffect(() => {
    let active = true;
    let offset = 0;
    let timer;
    const cache = getCaseCache();
    let output = [];
    let pending = [];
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
      setAnalysed(output.slice());
      if (entries.length) void saveCaseEntries(entries);
      if (offset < pending.length) timer = setTimeout(processBatch, 0);
    }
    loadCaseCache().then(() => {
      if (!active) return;
      output = cachedSolves(solves, cache);
      pending = solves.filter(solve => !solve.cases && !solve.dnf && !cachedCases(cache, solve));
      setAnalysed(output);
      if (pending.length) processBatch();
    });
    return () => { active = false; clearTimeout(timer); };
  }, [solves]);
  const stats = useMemo(() => computeStats(analysed), [analysed]);
  const otherCase = { id: 'other', name: 'A piece started outside the top layer or target slot', algs: [] };
  useEffect(() => {
    function onBack(event) {
      const location = event.state?.algorithms;
      if (!location) { onClose(); return; }
      setSet(location.set || null);
      setSelected(location.id == null ? null : location.set === 'F2L' && location.id === 'other' ? otherCase : allCases[location.set]?.find(item => item.id === location.id) || null);
    }
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, [onClose]);
  function openSet(name) { history.pushState({ screen: 'statistics', algorithms: { set: name } }, ''); setSet(name); }
  function openCase(item) { history.pushState({ screen: 'statistics', algorithms: { set, id: item.id } }, ''); setSelected(item); }
  const count = item => stats[set].get(item.id)?.count || 0;
  const cards = items => <div className="algorithm-grid">{items.map(item => <button className="algorithm-case" key={item.id} onClick={() => openCase(item)}><CaseImage set={set} item={item} /><span>{item.advanced ? item.name : `${set} ${item.id}`}</span><small>{item.advanced ? 'Advanced' : `x ${count(item)}`}</small></button>)}</div>;
  const selectedStats = selected && stats[set].get(selected.id);
  return <section className="card">
    <div className="section-heading"><h2>{selected ? selected.advanced ? `Advanced F2L ${selected.name}` : `${set} ${selected.id}` : set || 'Algorithms'}</h2><button onClick={() => history.back()}>Back</button></div>
    {analysed.length < solves.length && <p>Analyzing solves: {analysed.length}/{solves.length}</p>}
    {!set && <div className="algorithm-sets">{Object.keys(sets).map(name => <button key={name} onClick={() => openSet(name)}>{name} ({sets[name].length})</button>)}</div>}
    {set && !selected && (set === 'F2L' ? <>{F2L_GROUPS.map((group, index) => <div key={group}><h3>{group}</h3>{cards(index === F2L_GROUPS.length - 1 ? [...sets.F2L.filter(item => item.group === group), otherCase] : sets.F2L.filter(item => item.group === group))}</div>)}<details className="advanced-f2l" onToggle={event => setAdvancedOpen(event.currentTarget.open)}><summary>Advanced F2L ({ADVANCED_F2L_CASES.length})</summary><p>Cases with a pair piece in another slot. Other F2L slots may be affected. Cube nets show all six faces.</p>{advancedOpen && cards(ADVANCED_F2L_CASES)}</details></> : cards(sets[set]))}
    {selected && <><CaseImage key={`${set}-${selected.id}`} set={set} item={selected} />{!selected.advanced && selected.name && <h3>{selected.name}</h3>}<ul className="algorithm-list">{selected.algs.map((alg, index) => <li key={`${alg}-${index}`}><div>{index === 0 && selected.usage?.[0] > 0 && <span className="algorithm-best">★ Best · most used by pros</span>}<code>{alg}</code></div><button onClick={() => navigator.clipboard?.writeText(alg)}>Copy</button></li>)}</ul>{selected.algs.length > 0 && <p className="algorithm-source">{selected.usage?.[0] > 0 ? 'Ranked by recorded professional solves, among the verified options.' : 'Popularity data is unavailable for this case.'} {selected.source === 'bird' ? <a href="https://andydude.github.io/birdf2l/app/" target="_blank" rel="noreferrer">BirdF2L</a> : <a href="https://speedcube.quest/" target="_blank" rel="noreferrer">SpeedcubeQuest</a>}</p>}{selected.advanced ? <><p>Other F2L slots may be affected.</p><p>Advanced cases are not tracked in solve statistics yet.</p></> : <><p>Seen: {selectedStats?.count || 0}</p><p>Average: {selectedStats?.count ? `${(selectedStats.totalMs / selectedStats.count / 1000).toFixed(2)}s` : '—'} · Best: {Number.isFinite(selectedStats?.bestMs) ? `${(selectedStats.bestMs / 1000).toFixed(2)}s` : '—'} · TPS: {selectedStats?.totalMs ? (selectedStats.turns * 1000 / selectedStats.totalMs).toFixed(2) : '—'}</p></>}</>}
  </section>;
}

export default memo(Algorithms);
