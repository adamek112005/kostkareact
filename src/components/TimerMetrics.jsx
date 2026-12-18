import { useEffect, useId, useRef, useState } from 'react';
import HomeIcon from './HomeIcon.jsx';
import { calculateSolveMetrics } from '../domain/solveMetrics.js';

export default function TimerMetrics({ solve, item, icons, example }) {
  const { tps, fluency } = example ? { tps: 5.21, fluency: 78 } : calculateSolveMetrics(solve);
  const [showLabel, setShowLabel] = useState(false);
  const timeout = useRef(null);
  const clipId = `vial-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  useEffect(() => () => clearTimeout(timeout.current), []);
  function showFluency() {
    clearTimeout(timeout.current);
    setShowLabel(true);
    timeout.current = setTimeout(() => setShowLabel(false), 2000);
  }
  const drop = icons.fluency?.icon === 'Drop';
  const shape = drop ? "M26 5Q5 34 5 48a21 21 0 0 0 42 0Q47 34 26 5Z" : "M15 10h22v50a11 11 0 0 1-22 0z";
  return <>
    <div {...item("tps")} className="timer-tps" aria-label={tps === null ? 'TPS unavailable' : `${tps.toFixed(2)} TPS`}><strong>{tps === null ? '—' : tps.toFixed(2)}</strong><HomeIcon name={icons.tps?.icon}><span>TPS</span></HomeIcon></div>
    <div className="timer-fluency-wrap">
      <button {...item("fluency")} className="timer-fluency" onClick={showFluency} aria-label={fluency === null ? 'Fluency unavailable' : `Fluency ${fluency}%`}>
        <svg viewBox="0 0 52 76" aria-hidden="true">
          {icons.fluency?.icon === 'Ring' ? <g fill="none" strokeWidth="5">
            <circle cx="26" cy="38" r="22" stroke="var(--border)" />
            <circle cx="26" cy="38" r="22" stroke="var(--accent)" transform="rotate(-90 26 38)" pathLength="100" strokeDasharray={`${fluency ?? 0} 100`} />
          </g> : <>
          <defs><clipPath id={clipId}><path d={shape} /></clipPath></defs>
          <path d={shape} fill="var(--surface)" stroke="var(--subtle)" strokeWidth="2.5" />
          {fluency !== null && <rect x="0" y={71 - (drop ? 66 : 61) * fluency / 100} width="52" height="66" fill="var(--accent)" clipPath={`url(#${clipId})`} />}
          {!drop && <path d="M13 8h26" fill="none" stroke="var(--subtle)" strokeWidth="3" strokeLinecap="round" />}
          </>}
          <text x="26" y={icons.fluency?.icon === 'Ring' ? 42 : 48} textAnchor="middle" className="timer-fluency-value">{fluency === null ? '—' : `${fluency}%`}</text>
        </svg>
      </button>
      {showLabel && <span className="timer-fluency-label" role="status">Fluency</span>}
    </div>
  </>;
}
