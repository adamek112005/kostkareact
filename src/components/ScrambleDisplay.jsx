import { useRef } from 'react';

export default function ScrambleDisplay({ scramble, progress, phase, bubble, homeProps, shape, readyToSolve = true }) {
  const lastCorrect = useRef({ scramble, tokens: [] });
  if (lastCorrect.current.scramble !== scramble) lastCorrect.current = { scramble, tokens: [] };
  if (!progress?.wrong) lastCorrect.current.tokens = progress?.tokens || [];
  const tokens = progress?.wrong ? lastCorrect.current.tokens : progress?.tokens || [];

  const type = !shape || shape === 'auto' ? (bubble ? 'speech' : 'plain') : shape;
  return <div {...homeProps} className={`scramble solve-hidden${type === 'plain' ? '' : ' scramble-bubble bubble-' + type}`}>
    {type === 'cloud' && <svg className="cloud-frame" viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true">
      <path vectorEffect="non-scaling-stroke" d="M22 78 Q1 74 9 54 Q-2 32 22 26 Q21 6 55 12 Q77 0 106 10 Q132 0 153 9 Q186 0 206 11 Q244 1 257 14 Q282 10 282 30 Q304 38 290 58 Q298 74 273 79 Q272 96 240 88 Q209 99 188 89 Q164 100 142 90 Q111 99 90 89 Q56 99 49 87 Q23 92 22 78Z"/>
    </svg>}
    {progress?.wrong && <span className="scramble-undo" role="status">Go back: {progress.undo.join(' ')}</span>}
    <span className={progress?.wrong ? 'scramble-sequence is-hidden' : 'scramble-sequence'} aria-hidden={progress?.wrong || undefined}>
      {tokens.length ? tokens.map(({ token, displayToken, status }, index) => <span className={`scramble-token scramble-${status}`} key={index}>{displayToken || token}</span>) : scramble || 'Generating…'}
    </span>
    {!progress?.wrong && phase === 'armed' && <span className="scramble-ready">{readyToSolve ? 'Start solving!' : 'Wait 1 second…'}</span>}
  </div>;
}
