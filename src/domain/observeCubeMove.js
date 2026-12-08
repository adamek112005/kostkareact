import { applyFaceletMove } from './cubeEngine.js';

// Keep the visual state live even when solving is blocked until a reset.
export function observeCubeMove(state, move, now, listeners) {
  const before = state.facelets;
  state.facelets = applyFaceletMove(before, move);
  state.lastMoveAt = now;
  for (const listener of listeners) listener({ move, before, after: state.facelets });
  return !state.needsReset && state.phase !== 'interrupted';
}
