// Only the portion of a gap beyond 300 ms counts as a pause.
export function calculateSolveMetrics(solve) {
  if (!solve || solve.manual || !Array.isArray(solve.moves) || !solve.moves.length || !Number.isFinite(solve.ms) || solve.ms <= 0) {
    return { tps: null, fluency: null };
  }
  const tps = Number.isFinite(solve.count) && solve.count > 0 ? solve.count / (solve.ms / 1000) : null;
  const timestamps = solve.moves.map(move => move?.t);
  if (timestamps.length < 2 || timestamps.some((time, index) => !Number.isFinite(time) || time < 0 || time > solve.ms || (index > 0 && time < timestamps[index - 1])) || timestamps.at(-1) === timestamps[0]) {
    return { tps, fluency: null };
  }
  const pauses = timestamps.slice(1).reduce((sum, time, index) => sum + Math.max(0, time - timestamps[index] - 300), 0);
  return { tps, fluency: Math.round(Math.max(0, Math.min(1, 1 - pauses / solve.ms)) * 100) };
}
