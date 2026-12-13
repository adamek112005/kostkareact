import { normalizeFaceMove } from './faceMove.js';

// Some cubes report a slice as opposite face turns a few milliseconds apart. This is an
// interpretation, not a replacement for the recorded moves or cube state.
export const MAX_SIMULTANEOUS_MOVE_GAP_MS = 5;

export function areMovesNearlySimultaneous(first, second) {
  if (!first || !second || first.approximate || second.approximate ||
      !Number.isFinite(first.t) || !Number.isFinite(second.t)) return false;
  const gap = second.t - first.t;
  return gap >= 0 && gap <= MAX_SIMULTANEOUS_MOVE_GAP_MS;
}

export function inferSlicePair(first, second) {
  if (!areMovesNearlySimultaneous(first, second)) return null;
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
