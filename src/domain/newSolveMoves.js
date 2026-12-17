import { areMovesNearlySimultaneous } from './sliceInference.js';

export const NEW_SOLVE_MOVE_FORMAT = 'timed-pairs-v1';

// Calibration uses both clocks first. Preserve its resulting time and, only
// when needed, the former two-clock decision for detecting a simultaneous pair.
export function prepareNewSolveMoves(moves) {
  const result = moves.map(move => ({ m: move.m, t: move.t, ...(move.approximate ? { approximate: true } : {}) }));
  for (let i = 0; i < moves.length; i++) {
    for (const [offset, key] of [[1, 'simultaneousWithNext'], [2, 'simultaneousWithSecondNext']]) {
      if (i + offset >= moves.length) continue;
      const withClocks = areMovesNearlySimultaneous(moves[i], moves[i + offset]);
      const withoutClocks = areMovesNearlySimultaneous({ ...result[i], simultaneousWithNext: undefined, simultaneousWithSecondNext: undefined }, result[i + offset]);
      if (withClocks !== withoutClocks) result[i][key] = withClocks;
    }
  }
  return result;
}
