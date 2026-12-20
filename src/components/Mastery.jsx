import { useState, useEffect } from 'react';
import { collectMastery, levelFor, levels, levelTotals } from '../domain/mastery.js';
import { statisticsCache } from '../domain/statisticsCache.js';
import './mastery.css';

const tasks = new WeakMap();
export function useMastery(solves, enabled) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    if (!tasks.has(solves)) tasks.set(solves, collectMastery(solves, statisticsCache));
    tasks.get(solves).then(counts => {
      if (active) setResult({ solves, counts });
    }, () => {
      tasks.delete(solves);
      if (active) setResult({ solves, counts: false });
    });
    return () => { active = false; };
  }, [solves, enabled]);
  return result?.solves === solves ? result.counts : null;
}

export function LevelBadge({ counts, set, id }) {
  if (!counts) return null;
  const n = counts[set + id] || 0;
  const level = levelFor(n);
  return <small className="level-label" data-level={level} title={n + ' matches'}>{level}{level === 'Learning' && ' ' + n + '/5'}</small>;
}

export function Coverage({ counts, only }) {
  if (!counts) return <p role="status" className="stats-caption">{counts === false ? 'Match history unavailable.' : 'Checking recorded moves…'}</p>;
  return <>
    {(only ? [only] : ['OLL','PLL']).map(set => {
      const totals = levelTotals(set, counts);
      const total = Object.values(totals).reduce((a,b) => a+b, 0);
      return <div key={set} className="mastery-row">
        <div><strong>{only ? "Learned" : set}</strong> {totals.Learned}/{total}{!only && " learned"} <b>{Math.round(100*totals.Learned/total)}%</b></div>
        <div className="level-track" aria-hidden="true">{levels.map(level => <i key={level} data-level={level} style={{flex:totals[level]}} />)}</div>
        <div className="level-key">{levels.map(level => <span className="level-label" key={level} data-level={level}>{level} {totals[level]}</span>)}</div>
      </div>;
    })}
    {!only && <details className="level-help"><summary>How are levels calculated?</summary>
      <p>Unknown means no recorded match. Learning means 1–4 matches. Learned means 5 or more. Any listed algorithm counts, once per case per completed cube solve. A different solution may go unrecognized.</p>
    </details>}
  </>;
}
