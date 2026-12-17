import { analyzeSteps } from './cubeEngine.js';
import { normalizeFaceMove } from './faceMove.js';

function normalizeRecordedMove(move) {
  if (typeof move !== 'string') return null;
  const fourTurns = move.match(/^([URFDLB]w|[URFDLBurfdlbMESmes])4'?$/);
  if (fourTurns) return `${fourTurns[1].length === 2 ? fourTurns[1][0].toLowerCase() : /[mes]/.test(fourTurns[1]) ? fourTurns[1].toUpperCase() : fourTurns[1]}4`;
  return normalizeFaceMove(move);
}

export function savedSolveMs(solve) {
  if (Number.isFinite(solve?.ms) && solve.ms > 0) return solve.ms;
  const seconds = solve?.time == null ? NaN : Number(solve.time);
  return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : null;
}

export function readTimedMoves(solve) {
  const raw = Array.isArray(solve?.moves) ? solve.moves : String(solve?.moves || '').trim().split(/\s+/).filter(Boolean);
  const moves = raw.map(item => {
    if (typeof item === 'string') {
      const match = item.match(/^([^@]+)@(\d+(?:\.\d+)?)$/);
      const m = match && normalizeRecordedMove(match[1]);
      return m ? { m, t: Number(match[2]) } : null;
    }
    const m = item && normalizeRecordedMove(item.m);
    return m && Number.isFinite(item.t) ? { m, t: item.t } : null;
  });
  if (!moves.length || moves.some((move, index) => !move || move.t < 0 || (index > 0 && move.t < moves[index - 1].t)) || !moves.some(move => move.t > 0)) return null;
  return moves;
}

export function isCompleteAnalysis(result, solve, moves) {
  const steps = result?.steps;
  if (solve?.dnf || !steps || !moves?.length || !Number.isFinite(result.total?.time)) return false;
  const required = steps.filter(step => ['cross', 'slot', 'oll', 'pll'].includes(step.kind));
  return required.length === 7 && required.every(step => step.done) &&
    steps.some(step => step.kind === 'auf' && step.done) && result.total.time > 0 &&
    Math.abs(result.total.time - moves.at(-1).t) < 1;
}

// Older solves can use different clocks for the result and the move timestamps.
// Scale boundaries proportionally only when the entire timed solve is available.
export function normalizeAnalysisTimes(result, solve, moves) {
  const target = savedSolveMs(solve);
  if (!target || !isCompleteAnalysis(result, solve, moves) || target === result.total.time) return result;
  const scale = target / result.total.time;
  const steps = result.steps.map(step => {
    if (!step.done || !Number.isFinite(step.cum)) return { ...step };
    const end = Math.round(step.cum * scale);
    if (!Number.isFinite(step.time)) return { ...step, cum: end };
    const start = Math.round((step.cum - step.time) * scale);
    const first = Math.round((step.cum - step.time + (step.rec || 0)) * scale);
    const rec = first - start, exe = end - first, time = end - start;
    return { ...step, cum: end, rec, exe, time, tps: time > 0 ? (step.turns || 0) / (time / 1000) : 0 };
  });
  const unavailable = steps.some(step => step.statsUnavailable);
  const rec = unavailable ? null : steps.reduce((sum, step) => sum + (step.rec || 0), 0);
  const exe = unavailable ? null : steps.reduce((sum, step) => sum + (step.exe || 0), 0);
  return { ...result, steps, total: { ...result.total, time: target, rec, exe, tps: result.total.turns / (target / 1000) } };
}

export function analyzeTimedSolve(solve) {
  if (!solve || solve.manual || !solve.scramble) return null;
  const moves = readTimedMoves(solve);
  if (!moves) return null;
  try {
    const result = analyzeSteps({ ...solve, moves });
    if (!result) return null;
    const complete = isCompleteAnalysis(result, solve, moves);
    return { result: normalizeAnalysisTimes(result, solve, moves), rawResult: result, moves, complete };
  } catch { return null; }
}

export function fluencyPercentage(result, complete) {
  if (!complete || !Number.isFinite(result?.total?.rec) || !(result.total.time > 0)) return null;
  return Math.round(Math.max(0, Math.min(1, 1 - result.total.rec / result.total.time)) * 100);
}
