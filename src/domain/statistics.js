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
  const withTps = valid.filter(solve => !solve.manual && solve.tps != null && solve.tps !== '' && Number.isFinite(Number(solve.tps)) && Number(solve.tps) > 0);
  const withTurns = valid.filter(solve => !solve.manual && solve.count != null && solve.count !== '' && Number.isFinite(Number(solve.count)) && Number(solve.count) > 0);
  const history = solves.map(solve => solve.dnf ? Infinity : effectiveTime(solve));
  function lowerBound(values, target) {
    let low = 0, high = values.length;
    while (low < high) { const mid = (low + high) >>> 1; if (values[mid] < target) low = mid + 1; else high = mid; }
    return low;
  }
  const bestStarts = {};
  function bestAverage(count) {
    if (solves.length < count) return '—';
    const trim = Math.ceil(count * 0.05);
    const window = history.slice(0, count).sort((a, b) => a - b);
    let best = Infinity;
    for (let i = 0; i <= solves.length - count; i++) {
      let sum = 0;
      for (let j = trim; j < count - trim; j++) sum += window[j];
      const average = sum / (count - 2 * trim);
      if (average < best) {
        best = average;
        bestStarts[count] = i;
      }
      if (i < solves.length - count) {
        window.splice(lowerBound(window, history[i]), 1);
        const next = history[i + count];
        window.splice(lowerBound(window, next), 0, next);
      }
    }
    return Number.isFinite(best) ? formatTime(best) : 'DNF';
  }
  return { count: times.length, dnf: solves.filter(s => s.dnf).length, plus2: solves.filter(s => s.plus2).length,
    best: times.length ? formatTime(sorted[0]) : '—',
    worst: times.length ? formatTime(sorted.at(-1)) : '—', mean: formatTime(mean), median: formatTime(median),
    deviation: formatTime(times.length ? Math.sqrt(times.reduce((sum, time) => sum + (time - mean) ** 2, 0) / times.length) : NaN),
    tps: withTps.length ? formatTime(withTps.reduce((sum, solve) => sum + Number(solve.tps), 0) / withTps.length) : '—',
    moves: withTurns.length ? (withTurns.reduce((sum, solve) => sum + Number(solve.count), 0) / withTurns.length).toFixed(1) : '—',
    bestAo5: bestAverage(5), bestAo12: bestAverage(12), bestAo50: bestAverage(50), bestAo100: bestAverage(100), bestStarts,
    ao5: trimmedMean(solves, 5), ao12: trimmedMean(solves, 12),
    ao50: trimmedMean(solves, 50), ao100: trimmedMean(solves, 100) };
}
