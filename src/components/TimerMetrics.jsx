import { useEffect, useId, useRef, useState } from 'react';
import { calculateSolveMetrics } from '../domain/solveMetrics.js';

export default function TimerMetrics({ solve }) {
  const { tps, fluency } = calculateSolveMetrics(solve);
  const [showLabel, setShowLabel] = useState(false);
  const timeout = useRef(null);
  const clipId = `vial-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  useEffect(() => () => clearTimeout(timeout.current), []);
  function showFluency() {
    clearTimeout(timeout.current);
    setShowLabel(true);
    timeout.current = setTimeout(() => setShowLabel(false), 2000);
  }
  return <>
    <div className="timer-tps" aria-label={tps === null ? 'TPS unavailable' : `${tps.toFixed(2)} TPS`}><strong>{tps === null ? '—' : tps.toFixed(2)}</strong><span>TPS</span></div>
    <div className="timer-fluency-wrap">
      <button className="timer-fluency" onClick={showFluency} aria-label={fluency === null ? 'Fluency unavailable' : `Fluency ${fluency}%`}>
        <svg viewBox="0 0 52 76" aria-hidden="true">
          <defs><clipPath id={clipId}><path d="M15 10h22v50a11 11 0 0 1-22 0z" /></clipPath></defs>
          <path d="M15 10h22v50a11 11 0 0 1-22 0z" fill="var(--surface)" stroke="var(--subtle)" strokeWidth="2.5" />
          {fluency !== null && <rect x="14" y={71 - 61 * fluency / 100} width="24" height="61" fill="var(--accent)" clipPath={`url(#${clipId})`} />}
          <path d="M13 8h26" fill="none" stroke="var(--subtle)" strokeWidth="3" strokeLinecap="round" />
          <text x="26" y="48" textAnchor="middle" className="timer-fluency-value">{fluency === null ? '—' : `${fluency}%`}</text>
        </svg>
      </button>
      {showLabel && <span className="timer-fluency-label" role="status">Fluency</span>}
    </div>
  </>;
}
