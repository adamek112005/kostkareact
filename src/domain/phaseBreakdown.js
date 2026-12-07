import { combineLastLayerSteps } from './stepStats.js';
import { isCompleteAnalysis, normalizeAnalysisTimes, fluencyPercentage, savedSolveMs } from './solveAnalysis.js';
import { formatSolveTime } from './statistics.js';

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
