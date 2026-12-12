import { applyCubeRotation, applyFaceletMove } from './cubeEngine.js';
import { VERIFY_ENGINE } from './diagrams.js';
import { OLL_CASES, PLL_CASES, F2L_CASES } from './algorithms.js';
import { RECOMMENDED_ALGORITHMS } from './recommendedAlgorithms.js';
import { SPEEDCUBEDB_CASES } from './speedcubedbCases.js';
import { advancedCaseKey, advancedKeys } from './algorithmUsage.js';

const reference = Array.from({ length: 54 }, (_, index) => String.fromCharCode(0x100 + index)).join('');
const rotate = (state, path) => path.reduce(applyCubeRotation, state);
const rotations = (() => {
  const paths = [[]], seen = new Set([reference]);
  for (let i = 0; i < paths.length; i++) for (const move of ['x', 'y', 'z']) {
    const path = [...paths[i], move], state = rotate(reference, path);
    if (!seen.has(state)) { seen.add(state); paths.push(path); }
  }
  return paths;
})();
const notation = ({ sym, q }) => sym + (q === 2 ? '2' : q === 3 ? "'" : '');
const opposite = { U:'D', D:'U', R:'L', L:'R', F:'B', B:'F' };
let advancedCatalog;

export function consensusRotations(matches, stageStart, stageIndex, length) {
  if (!matches.length) return [];
  const result = [];
  for (let boundary = 0; boundary <= length; boundary++) {
    const rotationsAt = match => match.filter(group => group.rotation && group.start === boundary).map(group => group.label);
    const candidate = rotationsAt(matches[0]);
    if (candidate.length && matches.every(match => JSON.stringify(rotationsAt(match)) === JSON.stringify(candidate))) {
      candidate.forEach(label => result.push({ start: stageStart + boundary, end: stageStart + boundary, label, inferred: true, rotation: true, source: 'catalog', stageIndex }));
    }
  }
  return result;
}

// Match every recorded move in order, allowing an unrecorded cube rotation
// between steps. Compare unique sticker labels so no colour symmetry can hide
// an incorrect match. Raw moves are never changed.
export function matchRecordedAlgorithm(moves, algorithm, { allowTimedSlices = true } = {}) {
  const parsed = VERIFY_ENGINE.parseAlg(algorithm);
  if (!parsed || !moves.length) return [];
  const matches = [];
  function walk(tokenIndex, rawIndex, catalogState, rawState, groups) {
    if (tokenIndex === parsed.length) { if (rawIndex === moves.length) matches.push(groups); return; }
    const token = parsed[tokenIndex], label = notation(token);
    if ('xyz'.includes(token.sym)) { walk(tokenIndex + 1, rawIndex, applyCubeRotation(catalogState, label), rawState, [...groups, { start: rawIndex, end: rawIndex, label, inferred: true, rotation: true }]); return; }
    if (rawIndex >= moves.length) return;
    const expected = applyFaceletMove(catalogState, label);
    const first = moves[rawIndex], second = moves[rawIndex + 1];
    const options = [1];
    if (second && token.q === 2 && first.m === second.m && !first.m.endsWith('2')) options.push(2);
    if (allowTimedSlices && second && 'MES'.includes(token.sym) && opposite[first.m[0]] === second.m[0] &&
        !first.approximate && !second.approximate && Number.isFinite(first.t) && second.t - first.t === 1) options.push(2);
    for (const length of options) {
      let next = rawState;
      for (let i = 0; i < length; i++) next = applyFaceletMove(next, moves[rawIndex + i].m);
      if (!rotations.some(path => rotate(next, path) === expected)) continue;
      const exact = length === 1 && first.m === label;
      const ordinaryDouble = length === 2 && first.m === second.m && label === `${first.m[0]}2`;
      const inferred = !exact && !ordinaryDouble;
      walk(tokenIndex + 1, rawIndex + length, expected, next, [...groups, { start: rawIndex, end: rawIndex + length, label, inferred }]);
    }
  }
  for (const initial of [[], ['y'], ['y2'], ["y'"]]) walk(0, 0, rotate(reference, initial), reference, []);
  return matches;
}

export function catalogInterpretations(moves, stages, options = {}) {
  const output = new Map();
  output.rotations = [];
  for (const [stageIndex, stage] of stages.entries()) {
    const set = stage.kind === 'slot' ? 'F2L' : stage.kind?.toUpperCase();
    if (!['F2L', 'OLL', 'PLL'].includes(set) || !stage.caseId || stage.caseId === 'skip') continue;
    const item = ({ F2L: F2L_CASES, OLL: OLL_CASES, PLL: PLL_CASES })[set].find(entry => entry.id === stage.caseId);
    let advanced = [];
    if (set === 'F2L' && options.states?.[stage.start]) {
      advancedCatalog ||= SPEEDCUBEDB_CASES.map(entry => ({ entry, key: advancedCaseKey(entry.setup, true) }));
      const keys = new Set(advancedKeys(options.states[stage.start], stage.colors, true));
      advanced = advancedCatalog.filter(candidate => candidate.key && keys.has(candidate.key)).flatMap(candidate => candidate.entry.algs);
    }
    const algorithms = [...new Set([...(item?.algs || []), ...(RECOMMENDED_ALGORITHMS[set]?.[stage.caseId] || []).map(entry => entry.alg), ...advanced])];
    const recorded = moves.slice(stage.start, stage.end);
    const matches = algorithms.flatMap(alg => matchRecordedAlgorithm(recorded, alg, options));
    if (!matches.length) continue;
    // A compatible catalog algorithm may treat a 1 ms pair as ordinary
    // turns. Do not let the timing-only fallback override that evidence.
    for (let index = stage.start; index < stage.end; index++) output.set(index, { blocked: true });
    // Attribute a move only if every compatible catalog interpretation agrees.
    output.rotations.push(...consensusRotations(matches, stage.start, stageIndex, recorded.length));
    for (const group of matches[0].filter(candidate => candidate.inferred && !candidate.rotation)) {
      if (matches.every(match => match.some(candidate => candidate.inferred && candidate.start === group.start && candidate.end === group.end && candidate.label === group.label))) {
        const start = stage.start + group.start, end = stage.start + group.end;
        output.set(start, { start, end, label: group.label, inferred: true, source: 'catalog', physicalMoves: moves.slice(start, end).map(move => move.m) });
      }
    }
  }
  return output;
}
