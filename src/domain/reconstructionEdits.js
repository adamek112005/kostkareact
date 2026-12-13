import { applyCubeRotation, applyFaceletMove } from './cubeEngine.js';
import { normalizeFaceMove } from './faceMove.js';
import { remapMoveByRotations } from './reconstructionOrientation.js';
import { groupStageMoves } from './reconstruction.js';
import { inferSlicePair, sliceFrameRotation } from './sliceInference.js';

export function reconstructionSource(solve) {
  const moves = Array.isArray(solve.moves)
    ? solve.moves.map(move => typeof move === 'string' ? ['text', move] : ['move', move?.m ?? null, move?.t ?? null, Boolean(move?.approximate)])
    : ['text', String(solve.moves || '')];
  return JSON.stringify([solve.scramble || '', moves]);
}
export const reconstructionStageKey = (stage, index) => `${index}:${stage.kind || 'unclassified'}`;

export function parseEditedMoves(text) {
  if (typeof text !== 'string') throw new Error('Enter a sequence of moves.');
  const tokens = text.trim() ? text.trim().split(/\s+/) : [];
  return tokens.map(token => {
    const rotation = token.match(/^([xyz])([123])?(')?$/);
    if (rotation) {
      let turns = Number(rotation[2] || 1);
      if (rotation[3]) turns = (4 - turns) % 4;
      return rotation[1] + (turns === 1 ? '' : turns === 2 ? '2' : "'");
    }
    const move = normalizeFaceMove(token);
    if (!move) throw new Error(`Unsupported move: ${token}`);
    return move;
  });
}

// Replaying corrections never mutates the recorded solve. Stage boundaries and
// times remain those of the original recording; edited move timings are estimates.
export function buildEditedTimeline(data, catalogGroups, edits, inferSlices) {
  const steps = [];
  for (const [stageIndex, stage] of data.stages.entries()) {
    const key = reconstructionStageKey(stage, stageIndex);
    if (Object.hasOwn(edits, key)) {
      const moves = parseEditedMoves(edits[key]);
      const length = stage.end - stage.start;
      moves.forEach((label, index) => {
        const start = stage.start + Math.floor(index * length / moves.length);
        const end = stage.start + Math.floor((index + 1) * length / moves.length);
        steps.push({ label, start, end, stageIndex, edited: true, approximate: true, rotation: /^[xyz]/.test(label) });
      });
    } else {
      const groups = groupStageMoves(data.moves, stage.start, stage.end, { inferSlices, catalogGroups });
      const rotations = (catalogGroups?.rotations || []).filter(rotation => rotation.stageIndex === stageIndex);
      for (const group of groups) {
        steps.push(...rotations.filter(rotation => rotation.start === group.start));
        steps.push({ ...group, stageIndex });
      }
      steps.push(...rotations.filter(rotation => rotation.start === stage.end));
    }
  }
  // A state-based CFOP boundary can fall between two reports of the same
  // physical slice. Give the pair to the first stage without duplicating a
  // recorded move. Explicit edits or rotations remain authoritative boundaries.
  if (inferSlices) for (let index = 0; index + 1 < steps.length; index++) {
    const first = steps[index], second = steps[index + 1];
    if (first.edited || second.edited || first.rotation || second.rotation || first.stageIndex === second.stageIndex ||
        first.end - first.start !== 1 || second.end - second.start !== 1 || first.end !== second.start) continue;
    const a = data.moves[first.start], b = data.moves[second.start];
    const slice = inferSlicePair(a, b);
    if (!slice) continue;
    steps.splice(index, 2, { label: slice, start: first.start, end: second.end, stageIndex: first.stageIndex, inferred: true, physicalMoves: [a.m, b.m], crossesStage: true });
  }
  if (!data.states.length) return { steps, solved: false };
  let state = data.states[0];
  const rotations = [];
  for (const step of steps) {
    step.before = state;
    if (step.rotation) {
      state = applyCubeRotation(state, step.label);
      rotations.push(step.label);
      step.physicalMoves = [step.label];
    } else {
      const original = step.edited ? [step.label] : step.physicalMoves || data.moves.slice(step.start, step.end).map(move => move.m);
      step.physicalMoves = original.map(move => step.edited ? move : remapMoveByRotations(move, rotations));
      if (step.physicalMoves.some(move => !move)) throw new Error('Could not orient a recorded move.');
      if (step.inferred && step.physicalMoves.length === 2 && step.source !== 'catalog') {
        const slice = inferSlicePair({ ...data.moves[step.start], m: step.physicalMoves[0] }, { ...data.moves[step.start + 1], m: step.physicalMoves[1] });
        if (slice) {
          step.label = slice;
          step.hiddenRotation = sliceFrameRotation[slice];
          step.physicalMoves = [slice];
          state = applyFaceletMove(state, slice);
          rotations.push(step.hiddenRotation);
          step.after = state;
          continue;
        }
      }
      if (!step.edited && step.physicalMoves.length) {
        const first = step.physicalMoves[0];
        const mappedLabel = step.physicalMoves.length === 2 && first === step.physicalMoves[1] && !first.endsWith('2') ? `${first[0]}2` : step.physicalMoves.length === 1 ? first : step.label;
        if (mappedLabel !== step.label && step.source === 'catalog') step.inferred = true;
        else if (mappedLabel !== step.label && !step.inferred) { step.label = mappedLabel; step.inferred = true; step.source = 'orientation'; }
      }
      for (const move of step.physicalMoves) state = applyFaceletMove(state, move);
    }
    step.after = state;
  }
  const solved = Array.from({ length: 6 }, (_, index) => state.slice(index * 9, index * 9 + 9)).every(face => [...face].every(sticker => sticker === face[4]));
  return { steps, solved };
}
