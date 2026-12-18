import { normalizeAnalysisTimes } from './solveAnalysis.js';
import { combineLastLayerSteps } from './stepStats.js';

const isTimed = move => Number.isFinite(move?.t) && move.t >= 0;

export function lastLayerTiming({ moves, rawAnalysis }, solve) {
  if (!rawAnalysis?.steps || (solve.timingApproximate && !moves.some(move => move.approximate))) return {};
  const ordered = moves.every((move, i) => isTimed(move) && (!i || move.t >= moves[i - 1].t));
  const analysis = ordered ? normalizeAnalysisTimes(rawAnalysis, solve, moves) : rawAnalysis;
  const stages = combineLastLayerSteps(analysis).steps;
  const result = {};
  for (const kind of ['oll', 'pll']) {
    const stage = stages.find(step => step.kind === kind);
    if (!stage?.done || stage.skipped || stage.moveEnd <= stage.moveStart) continue;
    // Recognition also depends on the timestamp ending the previous stage.
    const samples = moves.slice(Math.max(0, stage.moveStart - 1), stage.moveEnd);
    if (samples.some((move, i) => !isTimed(move) || move.approximate || (i > 0 && move.t < samples[i - 1].t))) continue;
    // If any earlier time is missing, verify the local time span before
    // using the analyzer's values (the parser uses zero for missing clocks).
    if (!Number.isFinite(stage.time) || stage.time <= 0 || !Number.isFinite(stage.rec) || stage.rec < 0 || !Number.isFinite(stage.exe) || stage.exe < 0) continue;
    const algorithm = analysis.steps.find(step => step.kind === kind);
    result[kind.toUpperCase()] = {
      total: stage.time, recognition: stage.rec, execution: stage.exe, turns: stage.turns,
      algorithmMs: algorithm.exe > 0 ? algorithm.exe : null,
      tps: algorithm.exe > 0 ? algorithm.turns * 1000 / algorithm.exe : null,
    };
  }
  return result;
}

export function caseOccurrences(solves, analysed, set, id) {
  const field = set === 'OLL' ? 'o' : 'p';
  const lookup = new Map(analysed.map(solve => [solve.id, solve]));
  const attempts = [];
  let recognized = 0;
  solves.forEach((original, index) => {
    const solve = lookup.get(original.id);
    if (!solve || solve.manual || solve.dnf) return;
    const entry = solve.cases?.[field];
    if (!Array.isArray(entry) || entry[0] == null || entry[0] === 'skip') return;
    recognized++;
    if (String(entry[0]) === String(id)) attempts.push({ solve, number: solves.length - index, turns: entry[2] > 0 ? entry[2] : null });
  });
  return { recognized, attempts };
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

export function summarizeCaseAttempts(attempts, variantCount) {
  const timed = attempts.filter(attempt => attempt.timing);
  const pick = (items, metric) => median(items.map(item => item.timing?.[metric]));
  const variants = Array.from({ length: variantCount }, (_, index) => {
    const uses = attempts.filter(attempt => attempt.matches?.[index]);
    const times = uses.map(attempt => attempt.timing?.algorithmMs).filter(Number.isFinite);
    return { count: uses.length, median: median(times), timed: times.length };
  });
  const previous = timed.slice(10, 20);
  const latest = timed.slice(0, 10);
  return {
    timed: timed.length,
    total: pick(timed, 'total'), recognition: pick(timed, 'recognition'), execution: pick(timed, 'execution'),
    turns: median(attempts.map(attempt => attempt.timing?.turns ?? attempt.turns)),
    tps: pick(timed, 'tps'),
    best: timed.reduce((best, attempt) => !best || attempt.timing.total < best.timing.total ? attempt : best, null),
    slowest: timed.reduce((slowest, attempt) => !slowest || attempt.timing.total > slowest.timing.total ? attempt : slowest, null),
    progress: previous.length === 10 ? ['recognition', 'execution'].map(metric => ({ metric, previous: pick(previous, metric), latest: pick(latest, metric) })) : [],
    variants,
  };
}
