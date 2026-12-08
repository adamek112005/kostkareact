import { memo, useEffect, useMemo, useState } from 'react';
import { OLL_CASES, PLL_CASES, F2L_CASES, F2L_GROUPS } from '../domain/algorithms.js';
import CaseImage from './CaseImage.jsx';
import { getCaseCache, loadCaseCache, cachedCases, caseSignature, analyzeCases, saveCaseEntries } from '../domain/caseCache.js';

const sets = { OLL: OLL_CASES, PLL: PLL_CASES, F2L: F2L_CASES };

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
      setSelected(location.id == null ? null : location.set === 'F2L' && location.id === 'other' ? otherCase : sets[location.set]?.find(item => item.id === location.id) || null);
    }
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, [onClose]);
  function openSet(name) { history.pushState({ screen: 'statistics', algorithms: { set: name } }, ''); setSet(name); }
  function openCase(item) { history.pushState({ screen: 'statistics', algorithms: { set, id: item.id } }, ''); setSelected(item); }
  const count = item => stats[set].get(item.id)?.count || 0;
  const cards = items => <div className="algorithm-grid">{items.map(item => <button className="algorithm-case" key={item.id} onClick={() => openCase(item)}><CaseImage set={set} item={item} /><span>{set} {item.id}</span><small>x {count(item)}</small></button>)}</div>;
  const selectedStats = selected && stats[set].get(selected.id);
  return <section className="card">
    <div className="section-heading"><h2>{selected ? `${set} ${selected.id}` : set || 'Algorithms'}</h2><button onClick={() => history.back()}>Back</button></div>
    {analysed.length < solves.length && <p>Analyzing solves: {analysed.length}/{solves.length}</p>}
    {!set && <div className="algorithm-sets">{Object.keys(sets).map(name => <button key={name} onClick={() => openSet(name)}>{name} ({sets[name].length})</button>)}</div>}
    {set && !selected && (set === 'F2L' ? F2L_GROUPS.map((group, index) => <div key={group}><h3>{group}</h3>{cards(index === F2L_GROUPS.length - 1 ? [...sets.F2L.filter(item => item.group === group), otherCase] : sets.F2L.filter(item => item.group === group))}</div>) : cards(sets[set]))}
    {selected && <><CaseImage set={set} item={selected} /><h3>{selected.name}</h3><ul className="algorithm-list">{selected.algs.map((alg, index) => <li key={`${alg}-${index}`}><code>{index === 0 && <strong>Primary: </strong>}{alg}</code><button onClick={() => navigator.clipboard?.writeText(alg)}>Copy</button></li>)}</ul><p>Seen: {selectedStats?.count || 0}</p><p>Average: {selectedStats?.count ? `${(selectedStats.totalMs / selectedStats.count / 1000).toFixed(2)}s` : '—'} · Best: {Number.isFinite(selectedStats?.bestMs) ? `${(selectedStats.bestMs / 1000).toFixed(2)}s` : '—'} · TPS: {selectedStats?.totalMs ? (selectedStats.turns * 1000 / selectedStats.totalMs).toFixed(2) : '—'}</p></>}
  </section>;
}

export default memo(Algorithms);
