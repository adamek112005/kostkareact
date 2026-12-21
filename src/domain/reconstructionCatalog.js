import { applyCubeRotation, applyFaceletMove } from './cubeEngine.js';
import { VERIFY_ENGINE } from './diagrams.js';
import { OLL_CASES, PLL_CASES } from './algorithms.js';
import { libraryCases } from './libraryCases.js';
import { areMovesNearlySimultaneous, oppositeSlice } from './sliceInference.js';
import { inUse } from './algorithmPreferences.js';
import { normalizeFaceMove } from './faceMove.js';

const reference = Array.from({ length: 54 }, (_, index) => String.fromCharCode(0x100 + index)).join('');
const rotate = (state, path) => path.reduce(applyCubeRotation, state);
const rotations = (() => {
  const paths = [[]], seen = new Set([reference]);
  for (let i = 0; i < paths.length; i++) for (const move of ['x', 'y', 'z', "x'", "y'", "z'", 'x2', 'y2', 'z2']) {
    const path = [...paths[i], move], state = rotate(reference, path);
    if (!seen.has(state)) { seen.add(state); paths.push(path); }
  }
  return paths;
})();
// Shortest correction from a previous stage's frame to the selected variant.
export function frameCorrection(previous, target) {
  const from = rotate(reference, previous), to = rotate(reference, target);
  return rotations.find(path => rotate(from, path) === to) || [];
}

// A sensor can encode a wide turn as just the opposite face. Only
// replace it if the full labelled permutation agrees after one rotation.
export function wideFrameChange(physical, label) {
  const raw = physical.reduce(applyFaceletMove, reference);
  const target = applyFaceletMove(reference, label);
  if (raw === target) return '';
  return rotations.find(path => path.length === 1 && rotate(raw, path) === target)?.[0];
}

const notation = ({ sym, q }) => sym + (q === 2 ? '2' : q === 3 ? "'" : '');
// Only complete case variants can justify grouping delayed face reports.
export function matchCaseAlgorithm(moves, algorithm, options) {
  return matchRecordedAlgorithm(moves, algorithm, { ...options, ignoreBoundaryU: true, catalogSlices: true });
}
const sliceFaces = { M:'RL', E:'UD', S:'FB' };
// A wide turn and its cancelling outer layer leave only a slice.
// The sign is relative to the standard M, E and S directions.
function compactSlices(tokens) {
  const out = [];
  for (const token of tokens) {
    const prev = out.at(-1);
    if (prev && prev.sym !== token.sym && prev.sym.toUpperCase() === token.sym.toUpperCase() &&
        prev.q + token.q === 4 && 'URFDLB'.includes(token.sym.toUpperCase())) {
      const wide = token.sym === token.sym.toLowerCase() ? token : prev;
      out.pop();
      out.push({ sym: 'rl'.includes(wide.sym) ? 'M' : 'ud'.includes(wide.sym) ? 'E' : 'S',
        q: 'rub'.includes(wide.sym) ? 4 - wide.q : wide.q });
    } else out.push(token);
  }
  return out;
}

// Two adjacent labelled centres uniquely determine a rigid orientation.
// Check the full permutation only in that orientation, not all 24.
const orientations = new Map(rotations.map(path => {
  const frame = rotate(reference, path);
  return [frame[4] + frame[22], path];
}));
function samePosition(raw, expected) {
  const up = raw.indexOf(expected[4]), front = raw.indexOf(expected[22]);
  const path = orientations.get(reference[up] + reference[front]);
  return path && rotate(raw, path) === expected;
}
const isFaceAndSlice = (first, second) => Boolean(
  (sliceFaces[first.m[0]]?.includes(second.m[0]) || sliceFaces[second.m[0]]?.includes(first.m[0])) &&
  /^[URFDLBMES](?:2|')?$/.test(first.m) && /^[URFDLBMES](?:2|')?$/.test(second.m),
);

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
export function matchRecordedAlgorithm(moves, algorithm, { allowTimedSlices = true, ignoreBoundaryU = false, catalogSlices = false, keepYaw = false } = {}) {
  let parsed = VERIFY_ENGINE.parseAlg(algorithm);
  if (!parsed || !moves.length) return [];
  if (moves.some(move => /[13w]|2'/.test(move.m))) {
    moves = moves.map(move => ({ ...move, m: normalizeFaceMove(move.m) || move.m }));
  }
  const compact = compactSlices(parsed);
  if (compact.length < parsed.length) {
    const equivalent = matchRecordedAlgorithm(moves, compact.map(notation).join(' '), { allowTimedSlices, ignoreBoundaryU, catalogSlices, keepYaw });
    if (equivalent.length) return equivalent;
  }
  if (ignoreBoundaryU) {
    // Only the original upper face is AUF. After x/z, a written U can
    // be an essential side turn (e.g. Ja or Na).
    let frame = reference;
    const roles = parsed.map(token => {
      if ('xyz'.includes(token.sym)) {
        frame = applyCubeRotation(frame, notation(token));
        return 'rotation';
      }
      return token.sym === 'U' && frame[4] === reference[4] ? 'auf' : 'turn';
    });
    const first = roles.indexOf('turn'), last = roles.lastIndexOf('turn');
    if (first < 0) return [];
    parsed = parsed.filter((_, i) => roles[i] !== 'auf' || (i >= first && i <= last));
    // Keep indexes in the original recording. Allow the last U to belong
    // to an E pair, but never treat an explicit setup y as a face move.
    let start = 0, afterYaw = 0;
    while (start < moves.length && /^[Uy](?:[123])?'?$/.test(moves[start].m)) {
      if (moves[start].m.startsWith('y')) afterYaw = start + 1;
      start++;
    }
    const starts = Array.from({length: start - afterYaw + 1}, (_, i) => afterYaw + i);
    const ends = [moves.length];
    while (ends.at(-1) > 0 && /^U(?:2|')?$/.test(moves[ends.at(-1) - 1].m)) ends.push(ends.at(-1) - 1);
    const normalized = parsed.map(notation).join(' ');
    const matches = [];
    for (const start of starts) for (const end of ends) {
      if (start >= end) continue;
      const partial = matchRecordedAlgorithm(moves.slice(start, end), normalized, { allowTimedSlices, catalogSlices, keepYaw });
      for (const match of partial) matches.push(match.map(group => ({ ...group, start: group.start + start, end: group.end + start })));
    }
    return matches;
  }
  const fullVariant = catalogSlices && parsed.filter(token => !'xyz'.includes(token.sym)).length > 1;
  const reliablePair = (a, b) => allowTimedSlices && !a.approximate && !b.approximate &&
    ((fullVariant && Number.isFinite(a.t) && Number.isFinite(b.t) && b.t >= a.t) || areMovesNearlySimultaneous(a, b));
  const sliceCandidate = (a, b) => reliablePair(a, b) && oppositeSlice(a, b);
  const matches = [];
  function walk(tokenIndex, rawIndex, catalogState, rawState, groups) {
    if (tokenIndex === parsed.length) { if (rawIndex === moves.length) matches.push(groups); return; }
    const token = parsed[tokenIndex], label = notation(token);
    if ('xyz'.includes(token.sym)) { walk(tokenIndex + 1, rawIndex, applyCubeRotation(catalogState, label), rawState, [...groups, { start: rawIndex, end: rawIndex, label, inferred: true, rotation: true }]); return; }
    if (rawIndex >= moves.length) return;
    const expected = applyFaceletMove(catalogState, label);
    const first = moves[rawIndex], second = moves[rawIndex + 1];
    const options = [1];
    // Match equivalent repeated quarter turns, including three/four turns,
    // while still checking the entire resulting position below.
    if (first && /^[URFDLBMESurfdlb](?:2|')?$/.test(first.m)) {
      let quarterTurns = first.m.endsWith('2') ? 2 : first.m.endsWith("'") ? 3 : 1;
      for (let length = 2; length <= 4 && rawIndex + length <= moves.length; length++) {
        const move = moves[rawIndex + length - 1].m;
        if (move[0] !== first.m[0] || !/^[URFDLBMESurfdlb](?:2|')?$/.test(move)) break;
        quarterTurns = (quarterTurns + (move.endsWith('2') ? 2 : move.endsWith("'") ? 3 : 1)) % 4;
        // A reoriented slice can reverse direction. The labelled stickers
        // below decide which sign actually matches.
        if (quarterTurns === token.q || quarterTurns === 4 - token.q) options.push(length);
      }
    }
    if (second && 'MES'.includes(token.sym) && sliceCandidate(first, second)) options.push(2);
    if (second && 'MES'.includes(token.sym)) {
      const pair = [first, second].map(move => VERIFY_ENGINE.parseAlg(move.m)?.[0]);
      if (pair.every(Boolean) && compactSlices(pair).length === 1) options.push(2);
      if (allowTimedSlices && token.q === 2 && rawIndex + 3 < moves.length) {
        const third = moves[rawIndex + 2], fourth = moves[rawIndex + 3];
        const a = sliceCandidate(first, second), b = sliceCandidate(first, third);
        if ((a && a === sliceCandidate(third, fourth)) ||
            (b && b === sliceCandidate(second, fourth))) options.push(4);
      }
    }
    // A wide turn may also arrive as a face turn plus its adjacent slice.
    // The state comparison below verifies both the axis and direction.
    if (allowTimedSlices && second && 'urfdlb'.includes(token.sym) && isFaceAndSlice(first, second) &&
        reliablePair(first, second)) options.push(2);
    for (const length of options) {
      let next = rawState;
      for (let i = 0; i < length; i++) next = applyFaceletMove(next, moves[rawIndex + i].m);
      if (!samePosition(next, expected)) continue;
      const exact = length === 1 && first.m === label;
      const ordinaryDouble = length === 2 && first.m === second.m && label === `${first.m[0]}2`;
      const inferred = !exact && !ordinaryDouble;
      walk(tokenIndex + 1, rawIndex + length, expected, next, [...groups, { start: rawIndex, end: rawIndex + length, label, inferred }]);
    }
  }
  for (const initial of [[], ['y'], ['y2'], ["y'"]]) {
    const setup = keepYaw && initial.length
      ? [{ start:0, end:0, label:initial[0], inferred:true, rotation:true }] : [];
    walk(0, 0, rotate(reference, initial), reference, setup);
  }
  return matches;
}

export function catalogInterpretations(moves, stages, options = {}) {
  const output = new Map();
  output.rotations = [];
  output.matchedStages = new Set();
  for (const [stageIndex, stage] of stages.entries()) {
    const set = stage.kind?.toUpperCase();
    if (!['OLL', 'PLL'].includes(set) || !stage.caseId || stage.caseId === 'skip') continue;
    const item = ({ OLL: OLL_CASES, PLL: PLL_CASES })[set].find(entry => entry.id === stage.caseId);
    const listed = libraryCases[set].find(entry => entry.id === stage.caseId)?.algs || [];
    const algorithms = [...new Set([...listed, ...(item?.algs || [])])];
    const recorded = moves.slice(stage.start, stage.end);
    const preferred = algorithms.filter(alg => inUse(options.preferences, set, item, alg));
    const match = alg => matchCaseAlgorithm(recorded, alg, options);
    let selected = preferred.flatMap(alg => matchCaseAlgorithm(recorded, alg, { ...options, keepYaw:true }));
    // Preserve the actual matching frame. Combine the trial yaw and the
    // algorithm's setup, so e.g. y followed by y' adds no spurious regrip.
    for (const variant of selected) {
      const first = variant.findIndex(group => !group.rotation);
      const setup = variant.splice(0, first).map(group => group.label);
      const frame = rotate(reference, setup);
      variant[0].setup = orientations.get(frame[4] + frame[22]);
    }
    if (selected.length > 1) {
      // For multiple enabled variants prefer the one needing the fewest
      // inferred turns and regrips. Keep consensus on equal scores.
      const cost = variant => variant[0].setup.length + variant.filter(group => group.inferred).length;
      const best = Math.min(...selected.map(cost));
      selected = selected.filter(variant => cost(variant) === best);
    }
    const matches = selected.length ? selected : algorithms.filter(alg => !preferred.includes(alg)).flatMap(match);
    if (!matches.length) continue;
    output.matchedStages.add(stageIndex);
    // A compatible catalog algorithm may treat a near-simultaneous pair as ordinary
    // turns. Do not let the timing-only fallback override that evidence.
    for (let index = stage.start; index < stage.end; index++) output.set(index, { blocked: true });
    // Display catalog notation only where every compatible interpretation agrees.
    output.rotations.push(...consensusRotations(matches, stage.start, stageIndex, recorded.length));
    for (const group of matches[0].filter(candidate => !candidate.rotation)) {
      const start = stage.start + group.start, end = stage.start + group.end;
      const compatible = matches.map(match => match.find(candidate =>
        !candidate.rotation && candidate.start === group.start && candidate.end === group.end));
      if (!compatible.every(Boolean)) continue;
      // Different y orientations can name the very same recorded slice S or S'.
      // Require agreement on both boundaries and derive direction in the raw frame.
      let catalogSlice;
      if (compatible.every(candidate => /^[MES]/.test(candidate.label))) {
        if (end - start === 2) catalogSlice = oppositeSlice(moves[start], moves[start + 1]);
        if (end - start === 4) {
          const pair = oppositeSlice(moves[start], moves[start + 1]) || oppositeSlice(moves[start], moves[start + 2]);
          if (pair) catalogSlice = pair[0] + '2';
        }
      }
      if (!catalogSlice && !compatible.every(candidate => candidate.label === group.label)) continue;
      const setup = group.setup && compatible.every(candidate => candidate.setup === group.setup) ? group.setup : null;
      output.set(start, { start, end, ...(selected.length && { preferred:true }), ...(setup && { setup }), ...(catalogSlice && { catalogSlice }), label: catalogSlice || group.label,
        inferred: compatible.some(candidate => candidate.inferred), source: 'catalog',
        physicalMoves: moves.slice(start, end).map(move => move.m) });
    }
  }
  return output;
}
