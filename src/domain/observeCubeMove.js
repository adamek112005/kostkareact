import { applyFaceletMove } from './cubeEngine.js';

// Keep the visual state live even when solving is blocked until a reset.
export function observeCubeMove(state, move, now, listeners, onListenerError = () => {}) {
  const before = state.facelets;
  state.facelets = applyFaceletMove(before, move);
  state.lastMoveAt = now;
  for (const listener of listeners) {
    try { listener({ move, before, after: state.facelets }); }
    catch (error) { onListenerError(error); }
  }
  return !state.needsReset && state.phase !== 'interrupted';
}
