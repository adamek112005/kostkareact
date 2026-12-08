import { analyzeSteps, applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';
import { combineLastLayerSteps } from './stepStats.js';

const tokenPattern = /^([URFDLBMES](?:2'?|')?)(?:@(\d+(?:\.\d+)?))?$/;
function parseToken(item) {
  const text = typeof item === 'string' ? item.trim() : typeof item?.m === 'string' ? item.m.trim() : '';
  const match = text.match(tokenPattern);
  if (!match) return null;
  const rawTime = typeof item === 'string' ? match[2] : item.t;
  const time = rawTime != null && rawTime !== '' && Number.isFinite(Number(rawTime)) && Number(rawTime) >= 0 ? Number(rawTime) : null;
  return { m: match[1].replace(/2'$/, '2'), t: time, approximate: Boolean(item?.approximate) };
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
    moves.push(move);
    initial = applyFaceletMove(initial, move.m);
    states.push(initial);
  }
  if (!moves.length) return { error: invalid ? 'The first recorded move is invalid; reconstruction is unavailable.' : 'Move data unavailable for this solve.', moves, stages: [], states };
  let calculated = null;
  try { calculated = analyzeSteps({ ...solve, scramble, moves: moves.map(move => ({ m: move.m, t: move.t ?? 0 })) }); } catch { /* Show the valid moves without inferred stages. */ }
  const analyzed = combineLastLayerSteps(calculated);
  const stages = [];
  let cursor = 0, pair = 0, invalidRanges = false;
  for (const step of analyzed?.steps || []) {
    if (step.kind === 'slot') pair++;
    if (!step.done) continue;
    const start = step.moveStart, end = step.moveEnd;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start !== cursor || end < start || end > moves.length) { invalidRanges = true; break; }
    stages.push({ label: step.kind === 'slot' ? `Pair ${pair}` : step.label, start, end });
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
  return { moves, stages, states, hasTiming, partialTiming, warnings };
}

export function replayInterval(moves, index, mode, speed) {
  const even = 400;
  const previous = moves[index - 1]?.t, next = moves[index]?.t;
  const timed = index > 0 && Number.isFinite(previous) && Number.isFinite(next) && next >= previous;
  return Math.max(16, (mode === 'original' && timed ? next - previous : even) / speed);
}

// Group pairs only within one stage; the underlying move positions stay unchanged.
export function groupStageMoves(moves, start, end) {
  const groups = [];
  for (let index = start; index < end;) {
    const first = moves[index];
    const double = !first.m.endsWith('2') && index + 1 < end && moves[index + 1].m === first.m;
    const next = index + (double ? 2 : 1);
    const approximate = moves.slice(index, next).some((move, offset) => move.approximate || move.t === null || (index + offset > 0 && moves[index + offset - 1].t === null));
    groups.push({ label: double ? `${first.m[0]}2` : first.m, start: index, end: next, approximate });
    index = next;
  }
  return groups;
}
