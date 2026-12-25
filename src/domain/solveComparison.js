import { analyzeTimedSolve } from './solveAnalysis.js';
import { fullF2lSummary, preparePhaseBreakdown } from './phaseBreakdown.js';
import { effectiveTime, reliableMoves } from './statistics.js';

export function breakdown(solve) {
  const timed = analyzeTimedSolve(solve);
  if (!timed) return null;
  const analysis = preparePhaseBreakdown(timed.rawResult, solve, timed.moves);
  return { ...analysis, complete: timed.complete, moves: timed.moves,
    scale: timed.rawResult.total.time > 0 ? analysis.total.time / timed.rawResult.total.time : 1 };
}

export function stages(analysis) {
  const base = analysis.steps.filter(step => step.kind !== 'auf');
  const pairs = base.filter(step => step.kind === 'slot');
  const full = { ...fullF2lSummary(base), moveStart: pairs[0]?.moveStart, moveEnd: pairs.at(-1)?.moveEnd };
  return [base[0], full, ...base.slice(1)];
}

export function longestPause(analysis, step) {
  const { moves, scale } = analysis;
  if (!moves || !(step.moveEnd > step.moveStart) || step.moveEnd > moves.length) return null;
  let max = 0;
  for (let i = step.moveStart; i < step.moveEnd; i++) {
    max = Math.max(max, moves[i].t - (moves[i - 1]?.t ?? 0));
  }
  return max * scale;
}

export function addSample(stats, solve) {
  if (solve.unverifiedTime || solve.dnf || !(Number(solve.time) > 0) || !Number.isFinite(effectiveTime(solve))) return;
  function add(key, ms, rec = 0) {
    const row = stats[key] ??= { count: 0, mean: 0, best: Infinity, rec: 0 };
    row.count++;
    row.mean += (ms - row.mean) / row.count;
    row.rec += (rec - row.rec) / row.count;
    row.best = Math.min(row.best, ms);
  }
  add('total', effectiveTime(solve) * 1000);
  if (!reliableMoves(solve)) return;
  const analysis = breakdown(solve);
  if (!analysis?.complete) return;
  for (const step of stages(analysis)) {
    if (step.kind !== 'slot' && step.done && !step.skipped && step.time > 0) add(step.kind, step.time, step.rec);
  }
}
