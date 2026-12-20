import { analyzeTimedSolve, fluencyPercentage, savedSolveMs } from './solveAnalysis.js';
import { stageSamples } from './trainingStats.js';

const cache = new WeakMap();

export function calculateSolveMetrics(solve) {
  if (!solve || solve.manual || !savedSolveMs(solve)) return { tps: null, fluency: null };
  if (cache.has(solve)) return cache.get(solve);
  const time = savedSolveMs(solve);
  const hasMoves = Array.isArray(solve.moves) ? solve.moves.length > 0 : Boolean(String(solve.moves || '').trim());
  const tps = hasMoves && Number.isFinite(solve.count) && solve.count > 0 ? solve.count / (time / 1000) : null;
  const analysis = analyzeTimedSolve(solve);
  const fluency = analysis ? fluencyPercentage(analysis.result, analysis.complete) : null;
  const metrics = { tps, fluency, stages: stageSamples(analysis) };
  cache.set(solve, metrics);
  return metrics;
}
