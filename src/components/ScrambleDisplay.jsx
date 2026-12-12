import { useRef } from 'react';

export default function ScrambleDisplay({ scramble, progress, phase, bubble }) {
  const lastCorrect = useRef({ scramble, tokens: [] });
  if (lastCorrect.current.scramble !== scramble) lastCorrect.current = { scramble, tokens: [] };
  if (!progress?.wrong) lastCorrect.current.tokens = progress?.tokens || [];
  const tokens = progress?.wrong ? lastCorrect.current.tokens : progress?.tokens || [];

  return <div className={`scramble solve-hidden${bubble ? ' scramble-bubble' : ''}`}>
    {progress?.wrong && <span className="scramble-undo" role="status">Go back: {progress.undo.join(' ')}</span>}
    <span className={progress?.wrong ? 'scramble-sequence is-hidden' : 'scramble-sequence'} aria-hidden={progress?.wrong || undefined}>
      {tokens.length ? tokens.map(({ token, displayToken, status }, index) => <span className={`scramble-token scramble-${status}`} key={index}>{displayToken || token}</span>) : scramble || 'Generating…'}
    </span>
    {!progress?.wrong && phase === 'armed' && <span className="scramble-ready">Start solving!</span>}
  </div>;
}
