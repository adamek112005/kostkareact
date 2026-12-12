import { normalizeFaceMove } from './faceMove.js';

// Some cubes report a slice as opposite face turns 1 ms apart. This is an
// interpretation, not a replacement for the recorded moves or cube state.
export function inferSlicePair(first, second) {
  if (!first || !second || first.approximate || second.approximate ||
      !Number.isFinite(first.t) || !Number.isFinite(second.t) || second.t - first.t !== 1) return null;
  const a = normalizeFaceMove(first.m), b = normalizeFaceMove(second.m);
  if (!a || !b || !/^[URFDLB](?:2|')?$/.test(a) || !/^[URFDLB](?:2|')?$/.test(b)) return null;
  const faces = [a, b].sort((x, y) => x[0].localeCompare(y[0])).join(' ');
  const pairs = {
    "L R'": 'M', "L' R": "M'", 'L2 R2': 'M2',
    "D U'": 'E', "D' U": "E'", 'D2 U2': 'E2',
    "B' F": 'S', "B F'": "S'", 'B2 F2': 'S2',
  };
  return pairs[faces] || null;
}
