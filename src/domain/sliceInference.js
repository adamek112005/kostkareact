import { normalizeFaceMove } from './faceMove.js';

// Some cubes report a slice as opposite face turns a few milliseconds apart. This is an
// interpretation, not a replacement for the recorded moves or cube state.
export const MAX_SIMULTANEOUS_MOVE_GAP_MS = 5;
export const MAX_CUBE_PAIR_GAP_MS = 25;

export function areMovesNearlySimultaneous(first, second) {
  if (!first || !second || first.approximate || second.approximate) return false;
  const offset = Number.isInteger(first.recordedIndex) && Number.isInteger(second.recordedIndex) ? second.recordedIndex - first.recordedIndex : 1;
  if (offset === 1 && typeof first.simultaneousWithNext === 'boolean') return first.simultaneousWithNext;
  if (offset === 2 && typeof first.simultaneousWithSecondNext === 'boolean') return first.simultaneousWithSecondNext;
  const hasTimes = Number.isFinite(first.t) && Number.isFinite(second.t);
  const gap = hasTimes ? second.t - first.t : null;
  if (hasTimes && gap < 0) return false;
  // Calibrated move times use the cube clock, while several turns can share a
  // host notification timestamp. Require both clocks to agree within a short
  // bound: a batched packet alone cannot prove simultaneous physical turns.
  if (Number.isFinite(first.cubeTimestamp) && Number.isFinite(second.cubeTimestamp) &&
      Number.isFinite(first.localTimestamp) && Number.isFinite(second.localTimestamp)) {
    const cubeGap = second.cubeTimestamp - first.cubeTimestamp;
    const hostGap = second.localTimestamp - first.localTimestamp;
    return cubeGap >= 0 && hostGap >= 0 &&
      ((cubeGap <= MAX_SIMULTANEOUS_MOVE_GAP_MS && hostGap <= 100) ||
       (cubeGap <= MAX_CUBE_PAIR_GAP_MS && hostGap <= MAX_SIMULTANEOUS_MOVE_GAP_MS));
  }
  return hasTimes && gap <= MAX_SIMULTANEOUS_MOVE_GAP_MS;
}

export function inferSlicePair(first, second) {
  if (first?.turnCount || second?.turnCount) return null;
  if (!areMovesNearlySimultaneous(first, second)) return null;
  return oppositeSlice(first, second);
}

// Geometric candidate only. Without timing, require a full catalog match.
export function oppositeSlice(first, second) {
  if (first?.turnCount || second?.turnCount) return null;
  const a = normalizeFaceMove(first.m), b = normalizeFaceMove(second.m);
  if (!a || !b || !/^[URFDLB](?:2|')?$/.test(a) || !/^[URFDLB](?:2|')?$/.test(b)) return null;
  const faces = [a, b].sort((x, y) => x[0].localeCompare(y[0])).join(' ');
  const pairs = {
    "L' R": 'M', "L R'": "M'", 'L2 R2': 'M2',
    "D' U": 'E', "D U'": "E'", 'D2 U2': 'E2',
    "B F'": 'S', "B' F": "S'", 'B2 F2': 'S2',
  };
  return pairs[faces] || null;
}

// Rotate the recorded pair's reference frame to obtain the displayed slice.
// This rotation is internal to one replay step, not a separately recorded turn.
export const sliceFrameRotation = { M: "x'", "M'": 'x', M2: 'x2', E: "y'", "E'": 'y', E2: 'y2', S: 'z', "S'": "z'", S2: 'z2' };
