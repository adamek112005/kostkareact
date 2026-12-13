import { applyCubeRotation, applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';

const crossFaces = { white: 'U', yellow: 'D', green: 'F', blue: 'B', red: 'R', orange: 'L' };
const candidates = ['', "'", '2'].flatMap(suffix => [...'URFDLBMESurfdlb'].map(face => face + suffix));
// Unique labels also distinguish the centres moved by M, E and S.
const reference = Array.from({ length: 54 }, (_, index) => String.fromCharCode(0x100 + index)).join('');
const moveCache = new Map();

export function rotateReconstructionState(state, rotations) {
  return rotations.reduce((result, rotation) => applyCubeRotation(result, rotation), state);
}

export function remapMoveByRotations(move, rotations) {
  if (!rotations.length) return move;
  if (/^[URFDLBMESurfdlb]4$/.test(move)) {
    const mapped = remapMoveByRotations(move[0], rotations);
    return mapped ? `${mapped[0]}4` : null;
  }
  const key = `${rotations.join(' ')}|${move}`;
  if (moveCache.has(key)) return moveCache.get(key);
  const rotated = rotateReconstructionState(reference, rotations);
  const target = rotateReconstructionState(applyFaceletMove(reference, move), rotations);
  const mapped = candidates.find(candidate => applyFaceletMove(rotated, candidate) === target) || null;
  moveCache.set(key, mapped);
  return mapped;
}

export function orientReconstruction(crossColor, moves, states) {
  const crossFace = crossFaces[crossColor];
  if (!crossFace) return null;
  const choices = [[], ['x'], ["x'"], ['x2'], ['z'], ["z'"]];
  const rotations = choices.find(choice => rotateReconstructionState(SOLVED_FACELETS, choice)[31] === crossFace);
  if (!rotations) return null;
  if (!rotations.length) return { rotations, moves, states };

  const rotatedReference = rotateReconstructionState(reference, rotations);
  const lookup = new Map();
  for (const move of new Set(moves.map(item => item.m))) {
    if (/^[URFDLBMESurfdlb]4$/.test(move)) { lookup.set(move, remapMoveByRotations(move, rotations)); continue; }
    const target = rotateReconstructionState(applyFaceletMove(reference, move), rotations);
    const mapped = candidates.find(candidate => applyFaceletMove(rotatedReference, candidate) === target);
    if (!mapped) return null;
    lookup.set(move, mapped);
  }
  return {
    rotations,
    moves: moves.map(move => ({ ...move, m: lookup.get(move.m), ...(move.turnBase ? { turnBase: remapMoveByRotations(move.turnBase, rotations) } : {}) })),
    states: states.map(state => rotateReconstructionState(state, rotations)),
  };
}
