import { frameCorrection, wideFrameChange } from './reconstructionCatalog.js';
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

// Old edits could put the final adjustment in a separate PLL skip stage.
// Keep both corrections in their original order when unifying the stages.
export function reconstructionStageEdits(saved, data) {
  const edits = saved.stages;
  if (saved.version !== 1) return edits;
  const ollIndex = data.stages.findIndex(stage => stage.kind === 'oll');
  const pllIndex = data.stages.findIndex(stage => stage.kind === 'pll');
  const rawOll = data.rawAnalysis?.steps.find(stage => stage.kind === 'oll');
  const oll = data.stages[ollIndex], pll = data.stages[pllIndex];
  if (!rawOll || !oll || pll?.caseId !== 'skip' || oll.end <= rawOll.moveEnd) return edits;
  const ollKey = reconstructionStageKey(oll, ollIndex), pllKey = reconstructionStageKey(pll, pllIndex);
  if (!Object.hasOwn(edits, ollKey) && !Object.hasOwn(edits, pllKey)) return edits;
  const recorded = (start, end) => data.moves.slice(start, end).map(move => move.m).join(' ');
  const originalOll = Object.hasOwn(edits, ollKey) ? edits[ollKey] : recorded(oll.start, rawOll.moveEnd);
  const originalAuf = Object.hasOwn(edits, pllKey) ? edits[pllKey] : recorded(rawOll.moveEnd, oll.end);
  const merged = { ...edits, [ollKey]: `${originalOll} ${originalAuf}`.trim() };
  delete merged[pllKey];
  return merged;
}

export function parseEditedMoves(text) {
  if (typeof text !== 'string') throw new Error('Enter a sequence of moves.');
  const tokens = text.trim() ? text.trim().split(/\s+/) : [];
  return tokens.map(token => {
    const rotation = token.match(/^([xyz])([1234])?(')?$/);
    if (rotation) {
      let turns = Number(rotation[2] || 1);
      if (turns === 4) return `${rotation[1]}4${rotation[3] || ''}`;
      if (rotation[3]) turns = (4 - turns) % 4;
      return rotation[1] + (turns === 1 ? '' : turns === 2 ? '2' : "'");
    }
    const repeated = token.match(/^([URFDLB]w|[URFDLBurfdlbMESmes])([34])(')?$/);
    if (repeated) {
      const base = normalizeFaceMove(repeated[1] + (repeated[3] || ''));
      return `${base[0]}${repeated[2]}${base.endsWith("'") ? "'" : ''}`;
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
  let omittedF2lMoves = 0;
  for (const [stageIndex, stage] of data.stages.entries()) {
    const key = reconstructionStageKey(stage, stageIndex);
    const f2l = stage.kind === 'slot';
    if (Object.hasOwn(edits, key)) {
      const moves = parseEditedMoves(edits[key]);
      const length = stage.end - stage.start;
      moves.forEach((label, index) => {
        const start = stage.start + Math.floor(index * length / moves.length);
        const end = stage.start + Math.floor((index + 1) * length / moves.length);
        steps.push({ label, start, end, stageIndex, edited: true, approximate: true, rotation: /^[xyz]/.test(label) });
      });
    } else {
      const allGroups = groupStageMoves(data.moves, stage.start, stage.end, { inferSlices: inferSlices && !f2l, catalogGroups: f2l ? null : catalogGroups });
      const groups = f2l ? allGroups.filter(group => !/^[MESxyz]/.test(group.label)) : allGroups;
      if (f2l) omittedF2lMoves += allGroups.length - groups.length;
      const rotations = f2l ? [] : (catalogGroups?.rotations || []).filter(rotation => rotation.stageIndex === stageIndex);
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
        data.stages[first.stageIndex]?.kind === 'slot' || data.stages[second.stageIndex]?.kind === 'slot' ||
        first.end - first.start !== 1 || second.end - second.start !== 1 || first.end !== second.start) continue;
    const a = data.moves[first.start], b = data.moves[second.start];
    const slice = inferSlicePair(a, b);
    if (!slice) continue;
    steps.splice(index, 2, { label: slice, start: first.start, end: second.end, stageIndex: first.stageIndex, inferred: true, physicalMoves: [a.m, b.m], crossesStage: true });
  }
  if (!data.states.length) return { steps, solved: false, omittedF2lMoves };
  let state = data.states[0];
  const rotations = [];
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (step.setup) {
      for (const label of frameCorrection(rotations, step.setup)) {
        const before = state;
        state = applyCubeRotation(state, label);
        rotations.push(label);
        steps.splice(i++, 0, { label, start:step.start, end:step.start, stageIndex:step.stageIndex,
          rotation:true, inferred:true, source:'catalog', before, after:state, physicalMoves:[label] });
      }
    }
    step.before = state;
    if (step.rotation) {
      state = applyCubeRotation(state, step.label);
      rotations.push(step.label);
      step.physicalMoves = [step.label];
    } else {
      const original = step.edited ? [step.label] : step.physicalMoves || data.moves.slice(step.start, step.end).map(move => move.m);
      step.physicalMoves = original.map(move => step.edited ? move : remapMoveByRotations(move, rotations));
      if (step.physicalMoves.some(move => !move)) throw new Error('Could not orient a recorded move.');
      if (step.source === 'catalog' && /^[urfdlb]/.test(step.label)) {
        const correction = wideFrameChange(step.physicalMoves, step.label);
        if (correction) {
          step.hiddenRotation = correction;
          rotations.push(correction);
          step.physicalMoves = [step.label];
        }
      }
      if (step.catalogSlice || (step.inferred && step.physicalMoves.length === 2 && step.source !== 'catalog')) {
        const [firstOffset, secondOffset] = step.pairOffsets || [0, 1];
        const slice = step.catalogSlice ? remapMoveByRotations(step.catalogSlice, rotations)
          : inferSlicePair({ ...data.moves[step.start + firstOffset], m: step.physicalMoves[0] }, { ...data.moves[step.start + secondOffset], m: step.physicalMoves[1] });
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
        const repeated = step.physicalMoves.length > 1 && step.physicalMoves.every(move => move === first) && !first.endsWith('2');
        const mappedLabel = repeated ? `${first[0]}${step.physicalMoves.length}${step.physicalMoves.length > 2 && first.endsWith("'") ? "'" : ''}` : step.physicalMoves.length === 1 ? first : step.label;
        if (mappedLabel !== step.label && step.source === 'catalog') step.inferred = true;
        else if (mappedLabel !== step.label && !step.inferred) { step.label = mappedLabel; step.inferred = true; step.source = 'orientation'; }
      }
      for (const move of step.physicalMoves) state = applyFaceletMove(state, move);
    }
    step.after = state;
  }
  // Two consecutive reports of the same slice are a single M2/E2/S2
  // replay step. Keep the already computed end state and hidden frame changes.
  for (let index = 0; index < steps.length; index++) {
    const first = steps[index];
    if (!first.hiddenRotation || !/^[MES](?:')?$/.test(first.label)) continue;
    let count = 1;
    while (count < 4 && index + count < steps.length) {
      const next = steps[index + count];
      if (next.label !== first.label || next.hiddenRotation !== first.hiddenRotation || next.rotation || next.edited || steps[index + count - 1].end !== next.start) break;
      count++;
    }
    if (count < 2) continue;
    const items = steps.slice(index, index + count);
    const quarter = first.hiddenRotation.endsWith("'") ? 3 : 1;
    const turns = (quarter * count) % 4;
    const rotation = turns ? first.hiddenRotation[0] + (turns === 1 ? '' : turns === 2 ? '2' : "'") : null;
    steps.splice(index, count, { ...first, label: `${first.label[0]}${count}${count > 2 && first.label.endsWith("'") ? "'" : ''}`,
      end: items.at(-1).end, after: items.at(-1).after, physicalMoves: Array(count).fill(first.label),
      hiddenRotation: rotation, hiddenRotations: items.map(item => item.hiddenRotation), approximate: items.some(item => item.approximate) });
  }
  const solved = Array.from({ length: 6 }, (_, index) => state.slice(index * 9, index * 9 + 9)).every(face => [...face].every(sticker => sticker === face[4]));
  return { steps, solved, omittedF2lMoves };
}
