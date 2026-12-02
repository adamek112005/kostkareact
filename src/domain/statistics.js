export const effectiveTime = solve => Number(solve.time || 0) + (solve.plus2 ? 2 : 0);
export const formatTime = seconds => Number.isFinite(seconds) ? seconds.toFixed(2) : '—';
export const formatSolveTime = solve => solve.dnf ? 'DNF' : `${formatTime(effectiveTime(solve))}${solve.plus2 ? '+' : ''}`;

export function trimmedMean(solves, count) {
  if (solves.length < count) return '—';
  const trim = Math.ceil(count * 0.05);
  const times = solves.slice(0, count).map(s => s.dnf ? Infinity : effectiveTime(s)).sort((a, b) => a - b);
  if (times.filter(time => !Number.isFinite(time)).length > trim) return 'DNF';
  const kept = times.slice(trim, count - trim);
  return kept.length ? formatTime(kept.reduce((a, b) => a + b, 0) / kept.length) : 'DNF';
}

export function summarizeSolves(solves) {
  const times = solves.filter(s => !s.dnf).map(effectiveTime);
  const sorted = [...times].sort((a, b) => a - b);
  const mean = times.length ? times.reduce((a, b) => a + b, 0) / times.length : NaN;
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length ? (sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2) : NaN;
  const valid = solves.filter(s => !s.dnf);
  function bestAverage(count) {
    if (solves.length < count) return '—';
    let best = Infinity;
    for (let i = 0; i <= solves.length - count; i++) {
      const value = trimmedMean(solves.slice(i, i + count), count);
      if (value !== 'DNF' && value !== '—') best = Math.min(best, Number(value));
    }
    return Number.isFinite(best) ? formatTime(best) : 'DNF';
  }
  return { count: times.length, best: times.length ? formatTime(Math.min(...times)) : '—',
    worst: times.length ? formatTime(Math.max(...times)) : '—', mean: formatTime(mean), median: formatTime(median),
    deviation: formatTime(times.length ? Math.sqrt(times.reduce((sum, time) => sum + (time - mean) ** 2, 0) / times.length) : NaN),
    tps: valid.length ? formatTime(valid.reduce((sum, solve) => sum + (Number(solve.tps) || 0), 0) / valid.length) : '—',
    moves: valid.length ? (valid.reduce((sum, solve) => sum + (Number(solve.count) || 0), 0) / valid.length).toFixed(1) : '—',
    bestAo5: bestAverage(5), bestAo12: bestAverage(12),
    ao5: trimmedMean(solves, 5), ao12: trimmedMean(solves, 12),
    ao50: trimmedMean(solves, 50), ao100: trimmedMean(solves, 100) };
}
