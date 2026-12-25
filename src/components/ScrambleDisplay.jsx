import { useRef } from 'react';
import HomeIcon from './HomeIcon.jsx';
import { CUBE_FACE_COLORS } from '../domain/cubeColors.js';

function moveColor(token, colorful) {
  const color = colorful && CUBE_FACE_COLORS[token[0]?.toUpperCase()];
  return color ? { '--scramble-face-color': color } : undefined;
}

export default function ScrambleDisplay({
  scramble, progress, phase, bubble, homeProps, shape, readyToSolve = true, onEdit,
  scrambleSettings: { fallingMoves = true, disappearingMoves = true, colorfulMoves = false } = {},
}) {
  const lastCorrect = useRef({ scramble, tokens: [] });
  if (lastCorrect.current.scramble !== scramble) lastCorrect.current = { scramble, tokens: [] };
  if (!progress?.wrong) lastCorrect.current.tokens = progress?.tokens || [];
  const tokens = progress?.wrong ? lastCorrect.current.tokens : progress?.tokens || [];

  const type = !shape || shape === 'auto' ? (bubble ? 'speech' : 'plain') : shape;
  const isBubble = type !== 'plain';
  const wrong = Boolean(progress?.wrong);
  const armed = !wrong && phase === 'armed';
  const hideSequence = wrong || armed;
  const original = scramble ? scramble.trim().split(/\s+/) : [];
  const moves = tokens.length ? tokens : original.map(token => ({ token }));
  const completedMoves = !disappearingMoves ? 'keep' : fallingMoves ? 'fall' : 'hide';
  return <div {...homeProps} data-completed-moves={completedMoves} className={`scramble solve-hidden${isBubble ? ' scramble-bubble bubble-' + type : ''}`}>
    {type === 'cloud' && <svg className="cloud-frame" viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true">
      <path vectorEffect="non-scaling-stroke" d="M22 78 Q1 74 9 54 Q-2 32 22 26 Q21 6 55 12 Q77 0 106 10 Q132 0 153 9 Q186 0 206 11 Q244 1 257 14 Q282 10 282 30 Q304 38 290 58 Q298 74 273 79 Q272 96 240 88 Q209 99 188 89 Q164 100 142 90 Q111 99 90 89 Q56 99 49 87 Q23 92 22 78Z"/>
    </svg>}
    {type === 'comic' && <div className="comic-frame" aria-hidden="true">
      <svg viewBox="0 0 24 15">
        <path className="comic-tail-fill" d="M0 0 L5 13 L24 0 Z" />
        <path className="comic-tail-line" d="M0 0 L5 13 L24 0" />
      </svg>
    </div>}
    <div className="scramble-content">
      {onEdit && <button type="button" className="scramble-pencil" aria-label="Edit scramble" title="Edit scramble" onClick={onEdit}><HomeIcon name="Pencil" /></button>}
      {isBubble && original.length > 0 && <span className="scramble-measure" aria-hidden="true">
        {original.map((token, index) => <span className="scramble-token" key={index}>{token}</span>)}
      </span>}
      <span className={`scramble-sequence${hideSequence ? ' is-hidden' : ''}`} aria-hidden={hideSequence || undefined}>
        {moves.length ? moves.map(({ token, displayToken, status }, index) => {
          const color = moveColor(token, colorfulMoves);
          return <span key={index} className={`scramble-token${status ? ' scramble-' + status : ''}${color ? ' scramble-face-color' : ''}`}
            style={color}>
            {displayToken || token}
          </span>;
        }) : 'Generating…'}
      </span>
      {wrong && <span className="scramble-undo" role="status">Go back: {progress.undo.map((token, index) => {
        const color = moveColor(token, colorfulMoves);
        return <span key={index} className={color ? 'scramble-face-color' : undefined}
          style={color}>{token}{index < progress.undo.length - 1 ? ' ' : ''}</span>;
      })}</span>}
      {armed && <span className="scramble-ready" role="status">{readyToSolve ? 'Start solving!' : 'Wait 1 second…'}</span>}
    </div>
  </div>;
}
