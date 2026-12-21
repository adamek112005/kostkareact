import { useState, useEffect, useMemo } from 'react';
import { useAlgorithmPreferences } from './AlgorithmPreferences.jsx';
import { caseLevelKey, manualLevel } from '../domain/algorithmPreferences.js';
import { libraryCases } from '../domain/libraryCases.js';
import { loadMastery, levelFor, levels, levelTotals, recheckCase } from '../domain/mastery.js';
import { statisticsCache } from '../domain/statisticsCache.js';
import './mastery.css';

export function CaseLevel({ set, item, solves, onRefresh, children }) {
  const { preferences, save, busy } = useAlgorithmPreferences();
  const [message, setMessage] = useState('');
  const [checking, setChecking] = useState(false);
  const current = manualLevel(preferences, set, item);
  async function change(level) {
    setChecking(true);
    setMessage('');
    try {
      const saved = await save({ ...preferences, [caseLevelKey(set, item.id)]: { level } });
      if (!saved) { setMessage('Could not save or sync your preference.'); return; }
      if (level !== 'Learned' || set === 'F2L') return;
      const result = await recheckCase(solves, set, item.id, statisticsCache,
        n => setMessage(`Checking history… ${n} / ${solves.length}`));
      onRefresh();
      const summary = result.checked ? `${result.matched} of ${result.checked} recorded attempts matched.` : 'No replayable attempts for this case.';
      setMessage(summary + (result.failed ? ` Skipped ${result.failed} unreadable records.` : ''));
    } catch { setMessage('Could not finish updating this case.'); }
    finally { setChecking(false); }
  }
  return <>
    <div className="case-level-picker">
      <div className="case-level-heading"><strong>Case level</strong>{children}</div>
      <div className="case-level-options" role="radiogroup" aria-label="Case level">
        {['Automatic', ...levels].map(level => (
          <label key={level} data-level={level}>
            <input type="radio" name={caseLevelKey(set, item.id)} value={level}
              disabled={busy || checking} checked={(current || 'Automatic') === level}
              onChange={() => change(level)} />
            <span>{level === 'Automatic' ? (set === 'F2L' ? 'Unrated' : 'Auto') : level}</span>
          </label>
        ))}
      </div>
    </div>
    {message && <p className="stats-caption" role="status">{message}</p>}
  </>;
}
export function useMastery(solves, enabled, revision = 0) {
  const [result, setResult] = useState(null);
  const { preferences, report } = useAlgorithmPreferences();
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    loadMastery(solves, statisticsCache).then(counts => {
      if (active) {
        setResult({ solves, counts });
        report?.({ solves, counts });
      }
    }, () => {
      if (active) setResult({ solves, counts: false });
    });
    return () => { active = false; };
  }, [solves, enabled, revision, report]);
  return useMemo(() => {
    if (result?.solves !== solves || !result.counts) return result?.solves === solves ? result.counts : null;
    const counts = { ...result.counts };
    for (const set of ['OLL','PLL']) for (const item of libraryCases[set]) {
      const manual = manualLevel(preferences, set, item);
      if (manual) counts[set + item.id] = manual;
    }
    return counts;
  }, [solves, result, preferences]);
}

export function LevelBadge({ counts, set, id }) {
  if (!counts) return null;
  const n = counts[set + id] || 0;
  const level = levelFor(n);
  const manual = typeof n === 'string';
  return <small className="level-label" data-level={level} title={manual ? 'Set manually' : n + ' matches'}>{level}{!manual && level === 'Learning' && ' ' + n + '/5'}</small>;
}

export function Coverage({ counts, only }) {
  if (!counts) return <p role="status" className="stats-caption">{counts === false ? 'Match history unavailable.' : 'Checking recorded moves…'}</p>;
  return <>
    {(only ? [only] : ['OLL','PLL']).map(set => {
      const totals = levelTotals(set, counts);
      const total = Object.values(totals).reduce((a,b) => a+b, 0);
      return <div key={set} className="mastery-row">
        <div><strong>{only ? "Learned" : set}</strong> {totals.Learned}/{total}{!only && " learned"} <b>{Math.round(100*totals.Learned/total)}%</b></div>
        <div className="level-track" data-unrated={totals.Unknown === total} aria-hidden="true">{levels.map(level => <i key={level} data-level={level} style={{flex:totals[level]}} />)}</div>
        <div className="level-key">{levels.map(level => <span className="level-label" key={level} data-level={level}>{level} {totals[level]}</span>)}</div>
      </div>;
    })}
    {!only && <details className="level-help"><summary>How are levels calculated?</summary>
      <p>Automatic levels count each completed cube solve once. Unknown means no matches, Learning means 1–4 and Learned means 5 or more. A manual case level overrides the automatic level. In use gives a matching variant priority.</p>
    </details>}
  </>;
}
