import { applyCubeRotation, applyFaceletMove } from './cubeEngine.js';
import { VERIFY_ENGINE } from './diagrams.js';
import { normalizeFaceMove } from './faceMove.js';
import { buildReconstruction } from './reconstruction.js';

const reference = Array.from({ length: 54 }, (_, i) => String.fromCharCode(0x100 + i)).join('');
const faceMoves = [...'URFDLBMES'].flatMap(face => [face, `${face}2`, `${face}'`]);
const rotationCache = new Map();
const wide = { r: [['R', 1], ['M', 3]], l: [['L', 1], ['M', 1]], u: [['U', 1], ['E', 3]], d: [['D', 1], ['E', 1]], f: [['F', 1], ['S', 1]], b: [['B', 1], ['S', 3]] };
const corners = [[0,36,47],[2,45,11],[8,9,20],[6,18,38],[27,44,24],[29,26,15],[35,17,51],[33,53,42]];
const edges = [[1,46],[5,10],[7,19],[3,37],[28,25],[32,16],[34,52],[30,43],[21,41],[23,12],[14,48],[39,50]];
const centers = [4,13,22,31,40,49];

const token = (face, turns) => face + (turns === 2 ? '2' : turns === 3 ? "'" : '');
const rotate = (state, rotations) => rotations.reduce((f, move) => applyCubeRotation(f, move), state);

// Whole-cube rotations change which physical layer a subsequent turn names.
function unrotateMove(move, rotations) {
  if (!rotations.length) return move;
  const key = `${rotations.join(' ')}|${move}`;
  if (rotationCache.has(key)) return rotationCache.get(key);
  const oriented = rotate(reference, rotations);
  const target = applyFaceletMove(oriented, move);
  const mapped = faceMoves.find(candidate => rotate(applyFaceletMove(reference, candidate), rotations) === target) || null;
  rotationCache.set(key, mapped);
  return mapped;
}

function combineDoubleTurns(moves) {
  const out = [];
  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    if (moves[i + 1] === move && !move.endsWith('2')) { out.push(`${move[0]}2`); i++; }
    else out.push(move);
  }
  return out;
}

function sequenceKey(moves, set) {
  if (!moves?.length || moves.some(move => !move)) return null;
  const variants = [[], ['y'], ['y2'], ["y'"]].map(rotations => {
    let turns = moves.map(move => unrotateMove(move, rotations));
    if (turns.some(move => !move)) return null;
    turns = combineDoubleTurns(turns);
    if (set === 'OLL' || set === 'PLL') {
      while (turns.length && turns[0][0] === 'U') turns.shift();
      while (turns.length && turns.at(-1)[0] === 'U') turns.pop();
    }
    return turns.length ? turns.join(' ') : null;
  }).filter(Boolean);
  return variants.sort()[0] || null;
}

export function algorithmKey(algorithm, set) {
  const parsed = VERIFY_ENGINE.parseAlg(algorithm);
  if (!parsed) return null;
  const rotations = [], moves = [];
  for (const { sym, q } of parsed) {
    if ('xyz'.includes(sym)) { rotations.push(token(sym, q)); continue; }
    const parts = wide[sym] || [[sym, 1]];
    for (const [face, direction] of parts) {
      const move = unrotateMove(token(face, (direction * q) % 4), rotations);
      if (!move) return null;
      moves.push(move);
    }
  }
  return sequenceKey(moves, set);
}

function recordedKey(moves, set) {
  const normalized = moves.map(move => normalizeFaceMove(move.m));
  return normalized.every(Boolean) ? algorithmKey(normalized.join(' '), set) : null;
}

function caseKey(state, includeSlot = false) {
  if (!state || centers.some(index => !state[index])) return null;
  const colors = new Map(centers.map((index, i) => [state[index], 'URFDLB'[i]]));
  if (colors.size !== 6) return null;
  const normalized = [...state].map(color => colors.get(color));
  const corner = corners.find(indices => indices.map(i => normalized[i]).sort().join('') === 'DFR');
  const edge = edges.find(indices => indices.map(i => normalized[i]).sort().join('') === 'FR');
  if (!corner || !edge) return null;
  const pair = [...corner, ...edge].sort((a, b) => a - b).map(i => `${i}:${normalized[i]}`).join('|');
  return includeSlot ? `${pair};slot:${[29,26,15,23,12].map(i => normalized[i]).join('')}` : pair;
}

export function advancedKeys(state, slotColors, includeSlot = false) {
  if (!Array.isArray(slotColors) || slotColors.length !== 2) return [];
  const wanted = slotColors.slice().sort().join('');
  return [[], ['y'], ['y2'], ["y'"]].flatMap(rotations => {
    const oriented = rotate(state, rotations);
    if ([oriented[13], oriented[22]].sort().join('') !== wanted) return [];
    const key = caseKey(oriented, includeSlot);
    return key ? [key] : [];
  });
}

export function advancedCaseKey(setup, includeSlot = false) {
  const parsed = VERIFY_ENGINE.parseAlg(setup);
  if (!parsed) return null;
  const inverse = parsed.slice().reverse().map(({ sym, q }) => token(sym, (4 - q) % 4)).join(' ');
  const inverseParsed = VERIFY_ENGINE.parseAlg(inverse);
  return inverseParsed ? caseKey(VERIFY_ENGINE.applyInverseAndRecenter(inverseParsed), includeSlot) : null;
}

export function prepareUsageStages(solve) {
  if (solve?.dnf) return null;
  const rawMoves = Array.isArray(solve?.moves) ? solve.moves : String(solve?.moves || '').trim().split(/\s+/).filter(Boolean);
  if (!rawMoves.length) return null;
  const reconstruction = buildReconstruction(solve);
  if (reconstruction.error || reconstruction.moves.length !== rawMoves.length || !reconstruction.states.length) return null;
  const final = reconstruction.states.at(-1);
  if (!Array.from({ length: 6 }, (_, index) => final.slice(index * 9, index * 9 + 9)).every(face => [...face].every(sticker => sticker === face[4]))) return null;
  return reconstruction.stages.flatMap(stage => {
    const set = stage.kind === 'slot' ? 'F2L' : stage.kind?.toUpperCase();
    if (!['OLL', 'PLL', 'F2L'].includes(set) || !stage.caseId || stage.caseId === 'skip' || stage.end <= stage.start) return [];
    const state = reconstruction.states[stage.start];
    return [{ set, caseId: stage.caseId, key: recordedKey(reconstruction.moves.slice(stage.start, stage.end), set), advancedKeys: set === 'F2L' ? advancedKeys(state, stage.colors) : [], advancedSpecificKeys: set === 'F2L' ? advancedKeys(state, stage.colors, true) : [] }];
  });
}

// Count matching starting positions once per F2L stage, regardless of which
// algorithm solved the case. Equivalent orientations may share a count.
export function createAdvancedCaseCounter(items) {
  const index = { basic: new Map(), specific: new Map() };
  for (const item of items) {
    const key = advancedCaseKey(item.setup, Boolean(item.speedcubedb));
    if (!key) continue;
    const map = item.speedcubedb ? index.specific : index.basic;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item.id);
  }
  return stages => {
    const counts = new Map();
    for (const stage of stages || []) {
      if (stage.set !== 'F2L') continue;
      const matched = new Set();
      for (const [keys, map] of [[stage.advancedKeys, index.basic], [stage.advancedSpecificKeys, index.specific]]) {
        for (const key of keys || []) for (const id of map.get(key) || []) matched.add(id);
      }
      for (const id of matched) counts.set(id, (counts.get(id) || 0) + 1);
    }
    return counts;
  };
}

export function createUsageMatcher(set, item) {
  const keys = item.algs.map(alg => algorithmKey(alg, set));
  const advanced = item.advanced ? advancedCaseKey(item.setup, Boolean(item.speedcubedb)) : null;
  const match = stages => {
    const counts = keys.map(() => 0);
    for (const stage of stages || []) {
      const advancedMatches = item.speedcubedb ? stage.advancedSpecificKeys?.includes(advanced) : stage.advancedKeys?.includes(advanced);
      if (stage.set !== set || (item.advanced ? !advanced || !advancedMatches : stage.caseId !== item.id) || !stage.key) continue;
      const matches = keys.flatMap((key, index) => key && key === stage.key ? [index] : []);
      // Regrips are not recorded, so variants producing the same physical
      // sequence share a count rather than being attributed arbitrarily.
      for (const index of matches) counts[index]++;
    }
    return counts;
  };
  match.shared = keys.map((key, index) => Boolean(key && keys.some((other, otherIndex) => otherIndex !== index && other === key)));
  return match;
}

export const countUsage = (stages, set, item) => createUsageMatcher(set, item)(stages);
