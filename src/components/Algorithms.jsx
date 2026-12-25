import { lazy, memo, Suspense, useEffect, useLayoutEffect, useRef, useMemo, useState } from 'react';
import HomeIcon from './HomeIcon.jsx';
import { VariantControls } from './AlgorithmPreferences.jsx';
import LibraryBrowser from './LibraryBrowser.jsx';
import { libraryStats } from '../domain/libraryBrowser.js';
import { ADVANCED_F2L_CASES } from '../domain/recommendedAlgorithms.js';
import { SPEEDCUBEDB_CASES } from '../domain/speedcubedbCases.js';
import { getF2lCaseFacelets } from '../domain/diagrams.js';
import CaseImage from './CaseImage.jsx';
import { getCaseCache, loadCaseCache, cachedCases, caseSignature, compactCaseEntries, analyzeCases, saveCaseEntries } from '../domain/caseCache.js';
import AlgorithmCaseAnalysis from './AlgorithmCaseAnalysis.jsx';

import { libraryCases as sets } from '../domain/libraryCases.js';
import { useMastery, LevelBadge, CaseLevel } from './Mastery.jsx';

const allCases = { ...sets, F2L: [...sets.F2L, ...SPEEDCUBEDB_CASES, ...ADVANCED_F2L_CASES] };
const Cube3D = lazy(() => import('./Cube3D.jsx'));
const noMoves = () => () => {};


function cachedSolves(solves, cache) {
  return solves.flatMap(solve => {
    if (solve.cases || solve.dnf) return [solve];
    const cases = cachedCases(cache, solve);
    return cases ? [{ ...solve, cases }] : [];
  });
}

function Algorithms({ solves, onClose, initialSet = null, texture, onUpdateSolve }) {
  const [set, setSet] = useState(initialSet);
  const [revision, setRevision] = useState(0);
  const mastery = useMastery(solves, set === 'OLL' || set === 'PLL', revision);
  const [selected, setSelected] = useState(() => allCases[initialSet]?.find(item => item.id === history.state?.algorithms?.id) ?? null);
  const [advancedOpen, setAdvancedOpen] = useState(() => Boolean(history.state?.algorithms?.advanced));
  const analysed = useAnalysedSolves(solves);
  const pane = useRef(null);
  const position = useRef(0);
  useLayoutEffect(() => {
    const overlay = pane.current?.closest('.stats-overlay');
    if (overlay) overlay.scrollTop = selected ? 0 : position.current;
  }, [selected, set, advancedOpen]);
  const stats = useMemo(() => libraryStats(analysed, set), [analysed, set]);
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
    position.current = 0;
    setAdvancedOpen(advanced);
  }
  function openCase(item) {
    position.current = pane.current.closest('.stats-overlay')?.scrollTop || 0;
    history.pushState({ screen: 'statistics', algorithms: { set, id: item.id, advanced: advancedOpen } }, ''); setSelected(item); }
  return <div ref={pane}>
    {set && <div hidden={!!selected}>
      <LibraryBrowser key={set + advancedOpen} set={set} items={advancedOpen && set === 'F2L' ? SPEEDCUBEDB_CASES : sets[set]}
        advanced={advancedOpen} switchTab={switchF2lTab} mastery={mastery} stats={stats}
        loading={analysed.length < solves.length} openCase={openCase} />
    </div>}
    {(!set || selected) && <section className="card">
    <div className="section-heading"><h2>{!selected ? 'Algorithms' : set !== 'F2L' ? 'Case analysis' : selected.advanced ? selected.name : `F2L ${selected.id}`}</h2><button className="case-back" aria-label="Back" onClick={() => history.back()}><HomeIcon name="Chevron" /></button></div>
    {analysed.length < solves.length && set !== 'F2L' && <p>Analyzing solves: {analysed.length}/{solves.length}</p>}
    {!set && <div className="algorithm-sets">{Object.keys(sets).map(name => <button key={name} onClick={() => openSet(name)}>{name} ({sets[name].length})</button>)}</div>}
    {selected && <CaseLevel key={`level-${set}-${selected.id}`} set={set} item={selected} solves={solves} onRefresh={() => setRevision(n => n + 1)}>
      {set !== 'F2L' && <LevelBadge set={set} id={selected.id} counts={mastery} />}
    </CaseLevel>}
    {selected && set !== 'F2L' && <AlgorithmCaseAnalysis key={`${set}-${selected.id}`} solves={solves} analysed={analysed} set={set} item={selected} texture={texture} revision={revision} onUpdateSolve={onUpdateSolve} />}
    {selected && set === 'F2L' && <>
      {selected.advanced
        ? <div className="advanced-case-preview"><Suspense fallback={<p>Loading cube…</p>}><Cube3D key={selected.id} facelets={getF2lCaseFacelets(selected)} subscribeMoves={noMoves} texture="flat" /></Suspense><p>Drag to rotate</p></div>
        : <CaseImage key={selected.id} set={set} item={selected} />}
      {!selected.advanced && selected.name && <h3>{selected.name}</h3>}
      {selected.speedcubedb && <p>{selected.group}</p>}
      <ul className="algorithm-list">{selected.algs.map((alg, index) => <li key={`${alg}-${index}`}><div>{index === 0 && selected.usage?.[0] > 0 && <span className="algorithm-best"><HomeIcon name="Crown" />Most popular</span>}<code>{alg}</code>
        <VariantControls set={set} item={selected} alg={alg} index={index} />
      </div></li>)}</ul>
      {selected.generated && <p className="algorithm-count-note">The first solution is generated by reversing the case setup.</p>}
      {selected.advanced && <p>Other F2L slots may be affected.</p>}
    </>}
    </section>}
  </div>;
}

export default memo(Algorithms);

function useAnalysedSolves(solves) {
  const [analysed, setAnalysed] = useState(() => cachedSolves(solves, getCaseCache()));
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
  return analysed;
}

export function BreakdownCase(props) {
  const analysed = useAnalysedSolves(props.solves);
  return <AlgorithmCaseAnalysis {...props} analysed={analysed} revision={0} />;
}
