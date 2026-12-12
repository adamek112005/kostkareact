import { applyCubeRotation, applyFaceletMove } from './cubeEngine.js';
import { VERIFY_ENGINE } from './diagrams.js';
import { OLL_CASES, PLL_CASES, F2L_CASES } from './algorithms.js';
import { RECOMMENDED_ALGORITHMS } from './recommendedAlgorithms.js';
import { SPEEDCUBEDB_CASES } from './speedcubedbCases.js';
import { advancedCaseKey, advancedKeys } from './algorithmUsage.js';
import { areMovesNearlySimultaneous } from './sliceInference.js';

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
const sliceFaces = { M:'RL', E:'UD', S:'FB' };
const isFaceAndSlice = (first, second) => Boolean(
  (sliceFaces[first.m[0]]?.includes(second.m[0]) || sliceFaces[second.m[0]]?.includes(first.m[0])) &&
  /^[URFDLBMES](?:2|')?$/.test(first.m) && /^[URFDLBMES](?:2|')?$/.test(second.m),
);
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
export function matchRecordedAlgorithm(moves, algorithm, { allowTimedSlices = true, ignoreBoundaryU = false } = {}) {
  let parsed = VERIFY_ENGINE.parseAlg(algorithm);
  if (!parsed || !moves.length) return [];
  if (ignoreBoundaryU) {
    // Keep rotations in place while ignoring leading/trailing U turns in the catalog.
    parsed = parsed.slice();
    let first = parsed.findIndex(token => !'xyz'.includes(token.sym));
    while (first >= 0 && parsed[first].sym === 'U') { parsed.splice(first, 1); first = parsed.findIndex(token => !'xyz'.includes(token.sym)); }
    let last = parsed.findLastIndex(token => !'xyz'.includes(token.sym));
    while (last >= 0 && parsed[last].sym === 'U') { parsed.splice(last, 1); last = parsed.findLastIndex(token => !'xyz'.includes(token.sym)); }
    if (first < 0 || last < 0) return [];
    const starts = [0], ends = [moves.length];
    while (starts.at(-1) < moves.length && /^U(?:2|')?$/.test(moves[starts.at(-1)].m)) starts.push(starts.at(-1) + 1);
    while (ends.at(-1) > 0 && /^U(?:2|')?$/.test(moves[ends.at(-1) - 1].m)) ends.push(ends.at(-1) - 1);
    const normalized = parsed.map(notation).join(' ');
    const matches = [];
    for (const start of starts) for (const end of ends) {
      if (start >= end) continue;
      const partial = matchRecordedAlgorithm(moves.slice(start, end), normalized, { allowTimedSlices });
      for (const match of partial) matches.push(match.map(group => ({ ...group, start: group.start + start, end: group.end + start })));
    }
    return matches;
  }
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
        areMovesNearlySimultaneous(first, second)) options.push(2);
    // A wide turn may also arrive as a face turn plus its adjacent slice.
    // The state comparison below verifies both the axis and direction.
    if (allowTimedSlices && second && 'urfdlb'.includes(token.sym) && isFaceAndSlice(first, second) &&
        areMovesNearlySimultaneous(first, second)) options.push(2);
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
  output.matchedStages = new Set();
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
    const recommended = RECOMMENDED_ALGORITHMS[set]?.[stage.caseId] || [];
    const algorithms = [...new Set([...(recommended.length ? recommended.map(entry => entry.alg) : item?.algs || []), ...advanced])];
    const recorded = moves.slice(stage.start, stage.end);
    const matches = algorithms.flatMap(alg => matchRecordedAlgorithm(recorded, alg, { ...options, ignoreBoundaryU: true }));
    if (!matches.length) continue;
    output.matchedStages.add(stageIndex);
    // A compatible catalog algorithm may treat a near-simultaneous pair as ordinary
    // turns. Do not let the timing-only fallback override that evidence.
    for (let index = stage.start; index < stage.end; index++) output.set(index, { blocked: true });
    // Display catalog notation only where every compatible interpretation agrees.
    output.rotations.push(...consensusRotations(matches, stage.start, stageIndex, recorded.length));
    for (const group of matches[0].filter(candidate => !candidate.rotation)) {
      const compatible = matches.map(match => match.find(candidate => !candidate.rotation && candidate.start === group.start && candidate.end === group.end && candidate.label === group.label));
      if (compatible.every(Boolean)) {
        const start = stage.start + group.start, end = stage.start + group.end;
        output.set(start, { start, end, label: group.label, inferred: compatible.some(candidate => candidate.inferred), source: 'catalog', physicalMoves: moves.slice(start, end).map(move => move.m) });
      }
    }
  }
  return output;
}
