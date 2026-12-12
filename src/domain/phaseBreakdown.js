import { combineLastLayerSteps } from './stepStats.js';
import { isCompleteAnalysis, normalizeAnalysisTimes, fluencyPercentage, savedSolveMs } from './solveAnalysis.js';
import { formatSolveTime } from './statistics.js';

export function fullF2lSummary(steps) {
  const pairs = (steps || []).filter(step => step.kind === 'slot');
  if (pairs.length !== 4 || pairs.some(step => !step.done || (!step.skipped && !['time', 'rec', 'exe', 'turns'].every(key => Number.isFinite(step[key]))))) return { kind: 'fullF2l', label: 'Full F2L', done: false };
  const sum = key => pairs.reduce((total, pair) => total + (Number.isFinite(pair[key]) ? pair[key] : 0), 0);
  const duration = sum('time'), turns = sum('turns');
  return { kind: 'fullF2l', label: 'Full F2L', done: true, skipped: pairs.every(pair => pair.skipped), time: duration, rec: sum('rec'), exe: sum('exe'), turns, cum: pairs.at(-1).cum, tps: duration > 0 ? turns * 1000 / duration : 0 };
}

export function crossPairLabel(steps) {
  const pairs = (steps || []).filter(step => step.kind === 'slot');
  if (pairs.length !== 4 || pairs.some(step => !step.done)) return null;
  const skips = pairs.filter(step => step.skipped).length;
  return skips === 1 ? 'XCross' : skips === 2 ? '2xCross' : null;
}

export function preparePhaseBreakdown(result, solve, moves) {
  const complete = isCompleteAnalysis(result, solve, moves);
  const analysis = combineLastLayerSteps(normalizeAnalysisTimes(result, solve, moves));
  if (!analysis?.total) return analysis;

  const savedSeconds = solve.time == null ? NaN : Number(solve.time);
  const savedMs = savedSolveMs(solve);
  const fluency = fluencyPercentage(analysis, complete);
  const displayTime = Number.isFinite(savedSeconds) && savedSeconds >= 0
    ? `${formatSolveTime(solve)}${solve.dnf ? '' : 's'}`
    : null;
  const timeDifference = Number.isFinite(savedMs) && Number.isFinite(analysis.total.time)
    ? savedMs - analysis.total.time : null;

  return { ...analysis, displayTime, fluency, timeDifference, plus2: Boolean(solve.plus2) };
}
