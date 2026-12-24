import { SOLVED_FACELETS } from './cubeEngine.js';
import { normalizeFaceMove } from './faceMove.js';
import { scrambleState } from './scramble.js';

export const MAX_SCRAMBLE_MOVES = 200;

export function parseCustomScramble(input) {
  const text = input.trim().replace(/[’‘′`]/g, "'");
  if (!text) return { error:'Enter a scramble or follow moves on your cube.' };
  const tokens = text.split(/\s+/);
  if (tokens.length > MAX_SCRAMBLE_MOVES) return { error:'Use up to 200 moves.' };
  const moves = tokens.map(normalizeFaceMove);
  const invalid = moves.indexOf(null);
  if (invalid >= 0) return { error:'Invalid move ' + (invalid+1) + ' (' + tokens[invalid].slice(0,20) + ').' };
  const scramble = moves.join(' ');
  const target = scrambleState(scramble);
  if ([0,9,18,27,36,45].every(i => target.slice(i,i+9) === target[i].repeat(9))) {
    return { error:'This sequence leaves the cube solved.' };
  }
  return { scramble, target };
}

export function checkCustomStart(s, connected) {
  if (s.phase !== 'scrambling' || s.generating || s.pendingResult) return 'Wait for the next scramble.';
  if (!connected) return s.connection ? 'Wait for the connection to finish.' : null;
  if (!s.connection || s.syncing || s.resetting || s.gap || s.pendingMoves.size || s.deferredSnapshot) return 'Wait for the cube to sync.';
  if (s.needsReset || s.dataUncertain) return 'Solve the cube and press Reset first.';
  if (!s.followMoves && s.facelets !== SOLVED_FACELETS) return 'Start with a solved cube.';
  return null;
}
