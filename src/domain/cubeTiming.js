import { describeScramble } from './scramble.js';

export const SCRAMBLE_WAIT_MS = 1000;
export const POST_SOLVE_PENALTY_MS = 500;
// Give the Bluetooth event queue a brief opportunity to deliver a timestamped
// move made within the penalty window before the result is persisted.
export const POST_SOLVE_PACKET_GRACE_MS = 150;

export function inverseMove(move) {
  if (move.endsWith('2')) return move;
  return move.endsWith("'") ? move.slice(0, -1) : `${move}'`;
}

export function cubeScrambleProgress(state) {
  const progress = describeScramble(state.tracker);
  if ((state.phase === 'correcting' || state.phase === 'postsolve-correcting') && state.correctionMoves?.length) {
    return { ...progress, complete: false, wrong: true, undo: state.correctionMoves.slice().reverse().map(inverseMove) };
  }
  return progress;
}
