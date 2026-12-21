import { analyzeSteps, applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';
import { combineLastLayerSteps } from './stepStats.js';
import { normalizeFaceMove } from './faceMove.js';
import { orientReconstruction } from './reconstructionOrientation.js';
import { inferSlicePair } from './sliceInference.js';
import { NEW_SOLVE_MOVE_FORMAT } from './newSolveMoves.js';

const tokenPattern = /^((?:[URFDLB]w|[URFDLBurfdlbMESmes])(?:[1234]'?|')?)(?:@(\d+(?:\.\d+)?))?$/;
function parseToken(item) {
  const text = typeof item === 'string' ? item.trim() : typeof item?.m === 'string' ? item.m.trim() : '';
  const match = text.match(tokenPattern);
  if (!match) return null;
  const rawTime = typeof item === 'string' ? match[2] : item.t;
  const time = rawTime != null && rawTime !== '' && Number.isFinite(Number(rawTime)) && Number(rawTime) >= 0 ? Number(rawTime) : null;
  const repeated = match[1].match(/^(.+?)([34])(')?$/);
  const turnBase = repeated ? normalizeFaceMove(repeated[1] + (repeated[3] || '')) : null;
  const move = repeated?.[2] === '4' ? `${turnBase[0]}4` : normalizeFaceMove(match[1]);
  return { m: move, t: time, approximate: Boolean(item?.approximate),
    ...(typeof item?.simultaneousWithNext === 'boolean' ? { simultaneousWithNext: item.simultaneousWithNext } : {}),
    ...(typeof item?.simultaneousWithSecondNext === 'boolean' ? { simultaneousWithSecondNext: item.simultaneousWithSecondNext } : {}),
    ...(repeated ? { turnBase, turnCount: Number(repeated[2]) } : {}),
    ...(Number.isFinite(item?.localTimestamp) ? { localTimestamp: item.localTimestamp } : {}),
    ...(Number.isFinite(item?.cubeTimestamp) ? { cubeTimestamp: item.cubeTimestamp } : {}) };
}

export function buildReconstruction(solve) {
  const scramble = typeof solve?.scramble === 'string' ? solve.scramble.trim() : '';
  const rawMoves = Array.isArray(solve?.moves) ? solve.moves : String(solve?.moves || '').trim().split(/\s+/).filter(Boolean);
  if (!scramble) return { error: 'Scramble unavailable. Reconstruction cannot determine the starting state.', moves: [], stages: [], states: [] };
  const scrambleMoves = scramble.split(/\s+/).map(parseToken);
  if (scrambleMoves.some(move => !move || move.t !== null)) return { error: 'This scramble contains unsupported notation. Reconstruction cannot determine the starting state.', moves: [], stages: [], states: [] };
  let initial = scrambleMoves.reduce((state, move) => applyFaceletMove(state, move.m), SOLVED_FACELETS);
  const states = [initial], moves = [];
  let invalid = false;
  for (const raw of rawMoves) {
    const move = parseToken(raw);
    if (!move) { invalid = true; break; }
    if (solve.moveFormat === NEW_SOLVE_MOVE_FORMAT) move.recordedIndex = moves.length;
    moves.push(move);
    initial = applyFaceletMove(initial, move.m);
    states.push(initial);
  }
  if (!moves.length) return { error: invalid ? 'The first recorded move is invalid; reconstruction is unavailable.' : 'Move data unavailable for this solve.', moves, stages: [], states };
  let calculated = null;
  try { calculated = analyzeSteps({ ...solve, scramble: scrambleMoves.map(move => move.m).join(' '), moves: moves.map(move => ({ m: move.m, t: move.t ?? 0 })) }, { f2lMetrics: false }); } catch { /* Show the valid moves without inferred stages. */ }
  const analyzed = combineLastLayerSteps(calculated);
  const stages = [];
  let cursor = 0, pair = 0, invalidRanges = false;
  for (const step of analyzed?.steps || []) {
    if (step.kind === 'slot') pair++;
    if (!step.done) continue;
    const start = step.moveStart, end = step.moveEnd;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start !== cursor || end < start || end > moves.length) { invalidRanges = true; break; }
    stages.push({ label: step.kind === 'slot' ? `Pair ${pair}` : step.label, kind: step.kind, caseId: step.caseId, chip: step.chip, colors: step.colors, start, end });
    cursor = end;
  }
  if (invalidRanges) { stages.length = 0; cursor = 0; }
  if (cursor < moves.length) stages.push({ label: 'Unclassified moves', start: cursor, end: moves.length });
  const finalState = states.at(-1);
  const solved = Array.from({ length: 6 }, (_, index) => finalState.slice(index * 9, index * 9 + 9)).every(face => [...face].every(sticker => sticker === face[4]));
  const hasTiming = moves.some((move, index) => index > 0 && move.t !== null && moves[index - 1].t !== null && move.t > moves[index - 1].t);
  const partialTiming = Boolean(solve.timingApproximate) || moves.some((move, index) => move.approximate || move.t === null || (index > 0 && moves[index - 1].t !== null && move.t < moves[index - 1].t));
  const warnings = [];
  if (invalid) warnings.push('An invalid move was found. Only the valid recorded prefix is shown.');
  if (!solved) warnings.push('The recorded moves do not end with a solved cube; this reconstruction may be incomplete.');
  if (invalidRanges || !analyzed) warnings.push('The CFOP stages could not be determined reliably.');
  if (!hasTiming) warnings.push('Move timings are unavailable; playback uses even speed.');
  else if (partialTiming) warnings.push('Some move timings are unavailable or approximate; playback may be less precise.');
  const oriented = orientReconstruction(analyzed?.crossColor, moves, states);
  if (!oriented) warnings.push('The cross orientation could not be determined reliably; the original orientation is shown.');
  return { moves: oriented?.moves ?? moves, stages, states: oriented?.states ?? states, orientation: oriented?.rotations ?? [], crossColor: analyzed?.crossColor ?? null, hasTiming, partialTiming, warnings, rawAnalysis: calculated };
}

export function replayInterval(moves, index, mode, speed) {
  const even = 400;
  const previous = moves[index - 1]?.t, next = moves[index]?.t;
  const timed = index > 0 && Number.isFinite(previous) && Number.isFinite(next) && next >= previous;
  return Math.max(16, (mode === 'original' && timed ? next - previous : even) / speed);
}

export function reconstructionTimeLabel(solve, moves, index) {
  const rawTime = index === 0 ? 0 : moves[index - 1]?.t;
  const previous = index > 1 ? moves[index - 2]?.t : 0;
  const approximate = index > 0 && (solve.timingApproximate || moves[index - 1]?.approximate || (Number.isFinite(previous) && Number.isFinite(rawTime) && rawTime < previous));
  const current = Number.isFinite(rawTime) ? `${approximate ? '~' : ''}${(rawTime / 1000).toFixed(2)}s` : '—';
  const seconds = solve.time == null || solve.time === '' ? NaN : Number(solve.time);
  const recorded = Number.isFinite(seconds) && seconds >= 0 ? seconds : Number.isFinite(solve.ms) && solve.ms >= 0 ? solve.ms / 1000 : NaN;
  const total = Number.isFinite(recorded) ? `${(recorded + (!solve.dnf && solve.plus2 ? 2 : 0)).toFixed(2)}s${solve.dnf ? ' (DNF)' : solve.plus2 ? ' (+2)' : ''}` : '—';
  return `${current} / ${total}`;
}

// Group pairs only within one stage; the underlying move positions stay unchanged.
export function groupStageMoves(moves, start, end, { inferSlices = false, catalogGroups = null } = {}) {
  const groups = [];
  const priority = group => group?.preferred || group?.catalogSlice || (group?.label && /^[urfdlb]/.test(group.label));
  for (let index = start; index < end;) {
    const first = moves[index];
    const catalog = catalogGroups?.get(index);
    if (priority(catalog) && catalog.end <= end) {
      const approximate = moves.slice(index, catalog.end).some(move => move.approximate || move.t === null);
      groups.push({ ...catalog, approximate });
      index = catalog.end;
      continue;
    }
    const slice = inferSlices && index + 1 < end ? inferSlicePair(first, moves[index + 1]) : null;
    let sliceDouble = null;
    if (inferSlices && !slice && index + 3 < end && first.m === moves[index + 1].m && moves[index + 2].m === moves[index + 3].m && !first.m.endsWith('2') && !moves[index + 2].m.endsWith('2')) {
      const a = inferSlicePair(first, moves[index + 2]);
      const b = inferSlicePair(moves[index + 1], moves[index + 3]);
      if (a && a === b && !a.endsWith('2')) sliceDouble = `${a[0]}2`;
    }
    let repetitions = 1;
    if (!slice && !sliceDouble && !first.turnCount && /^[URFDLBMESurfdlb](?:')?$/.test(first.m)) {
      while (repetitions < 4 && index + repetitions < end && moves[index + repetitions].m === first.m &&
        !moves[index + repetitions].turnCount && !priority(catalogGroups?.get(index + repetitions)) &&
        !(inferSlices && index + repetitions + 1 < end && inferSlicePair(moves[index + repetitions], moves[index + repetitions + 1]))) repetitions++;
    }
    if (!slice && !sliceDouble && repetitions === 1 && !first.turnCount && catalog && catalog.end <= end) {
      const approximate = moves.slice(index, catalog.end).some(move => move.approximate || move.t === null);
      groups.push({ ...catalog, approximate });
      index = catalog.end;
      continue;
    }
    const next = index + (sliceDouble ? 4 : slice ? 2 : repetitions);
    const approximate = moves.slice(index, next).some((move, offset) => move.approximate || move.t === null || (index + offset > 0 && moves[index + offset - 1].t === null));
    const repeatedLabel = first.turnCount ? `${first.turnBase[0]}${first.turnCount}${first.turnBase.endsWith("'") ? "'" : ''}` : repetitions > 1 ? `${first.m[0]}${repetitions}${repetitions > 2 && first.m.endsWith("'") ? "'" : ''}` : first.m;
    groups.push({ label: sliceDouble || slice || repeatedLabel, start: index, end: next, approximate,
      ...(sliceDouble ? { inferred: true, pairOffsets: [0, 2], physicalMoves: [`${first.m[0]}2`, `${moves[index + 2].m[0]}2`] } : slice ? { inferred: true, physicalMoves: [first.m, moves[index + 1].m] } : first.turnCount ? { physicalMoves: Array(first.turnCount).fill(first.turnBase) } : {}) });
    index = next;
  }
  return groups;
}

export function createReplaySteps(moves, stages, options) {
  return stages.flatMap(stage => groupStageMoves(moves, stage.start, stage.end, options));
}

// Preserve the original stage indexes and move ranges used by saved edits.
// Pair boundaries are an approximate interpretation of the recorded states.
export function reconstructionDisplayStages(stages) {
  let pair = 0;
  return stages.map((stage, index) => {
    if (stage.kind === 'slot') pair++;
    return { ...stage, label: stage.kind === 'slot' ? stage.label || `Pair ${pair}` : stage.label, indices: [index] };
  });
}

export function replayStepInterval(moves, steps, index, mode, speed) {
  const step = steps[index];
  if (!step) return 16;
  const previous = index > 0 ? moves[steps[index - 1].end - 1]?.t : moves[step.start]?.t;
  const next = moves[step.end - 1]?.t;
  const hasInterval = (index > 0 || step.end - step.start > 1) && Number.isFinite(previous) && Number.isFinite(next) && next >= previous;
  return Math.max(16, (mode === 'original' && hasInterval ? next - previous : 400) / speed);
}
