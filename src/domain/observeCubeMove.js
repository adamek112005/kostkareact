import { applyFaceletMove } from './cubeEngine.js';

// Keep the visual state live even when solving is blocked until a reset.
export function observeCubeMove(state, move, now, listeners, onListenerError = () => {}, timing = {}) {
  const before = state.facelets;
  state.facelets = applyFaceletMove(before, move);
  state.lastMoveAt = now;
  for (const listener of listeners) {
    try { listener({ ...timing, t: now, move, before, after: state.facelets }); }
    catch (error) { onListenerError(error); }
  }
  return !state.needsReset && state.phase !== 'interrupted';
}
