import { analyzeSteps, applyFaceletMove, SOLVED_FACELETS } from './cubeEngine.js';
import { combineLastLayerSteps } from './stepStats.js';
import { normalizeAnalysisTimes } from './solveAnalysis.js';

const movePattern = /^[URFDLBurfdlbMES](?:2|')?$/;

// Imported files without timestamps cannot provide reliable stage durations.
export function getSolveStages(solve) {
  if (!solve || typeof solve.scramble !== 'string' || !solve.scramble.trim()) return null;
  const rawMoves = Array.isArray(solve.moves) ? solve.moves : String(solve.moves || '').trim().split(/\s+/).filter(Boolean);
  const moves = rawMoves.map(item => {
    if (typeof item === 'string') {
      const match = item.match(/^([^@]+)@(\d+(?:\.\d+)?)$/);
      return match ? { m: match[1], t: Number(match[2]) } : null;
    }
    return item && typeof item.m === 'string' && typeof item.t === 'number' ? { m: item.m, t: item.t } : null;
  });
  if (!moves.length || moves.some((move, index) => !move || !movePattern.test(move.m) || !Number.isFinite(move.t) || move.t < 0 || (index > 0 && move.t < moves[index - 1].t)) || moves.at(-1).t <= 0) return null;
  const scramble = solve.scramble.trim().split(/\s+/);
  if (scramble.some(move => !movePattern.test(move))) return null;
  try {
    const scrambled = scramble.reduce(applyFaceletMove, SOLVED_FACELETS);
    const final = moves.reduce((state, move) => applyFaceletMove(state, move.m), scrambled);
    if (final !== SOLVED_FACELETS) return null;
    const result = normalizeAnalysisTimes(analyzeSteps({ ...solve, moves }), solve, moves);
    const required = result?.steps.filter(step => ['cross', 'slot', 'oll', 'pll'].includes(step.kind));
    if (!required || required.length !== 7 || required.some(step => !step.done)) return null;
    const stages = [0, 0, 0, 0];
    const pairs = [];
    const stageIndex = { cross: 0, slot: 1, oll: 2, pll: 3, auf: 3 };
    let previous = 0;
    for (const step of result.steps) {
      if (!step.done) continue;
      if (!Number.isFinite(step.cum) || step.cum < previous) return null;
      const duration = step.cum - previous;
      stages[stageIndex[step.kind]] += duration;
      if (step.kind === 'slot') pairs.push(duration);
      previous = step.cum;
    }
    const total = stages.reduce((sum, value) => sum + value, 0);
    if (stages.some(value => !Number.isFinite(value) || value < 0) || total <= 0 || Math.abs(total - result.total.time) > 1) return null;
    const combined = combineLastLayerSteps(result);
    const stageDetails = combined.steps.filter(step => ['cross', 'oll', 'pll'].includes(step.kind));
    const pairDetails = combined.steps.filter(step => step.kind === 'slot');
    return { crossColor: result.crossColor, stages, pairs: pairs.length === 4 ? pairs : null, stageDetails, pairDetails: pairDetails.length === 4 ? pairDetails : null };
  } catch { return null; }
}
