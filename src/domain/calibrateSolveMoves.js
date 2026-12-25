// Delayed history arrives in bursts. Receipt time is not a measurement of
// the turn. Use a proportion only for a genuine, interior host timestamp.
function fillGaps(times, moves) {
  const estimates = new Set();
  for (let i = 1; i < times.length - 1; i++) {
    if (times[i] !== null) continue;
    const start = i - 1;
    let end = i + 1;
    while (end < times.length && times[end] === null) end++;
    if (end === times.length) break;
    const first = moves[start].localTimestamp, last = moves[end].localTimestamp;
    let previous = first;
    const timed = Number.isFinite(first) && Number.isFinite(last) && moves.slice(i, end).every(move => {
      if (!Number.isFinite(move.localTimestamp) || move.localTimestamp <= previous || move.localTimestamp >= last) return false;
      previous = move.localTimestamp;
      return true;
    });
    for (let j = i; j < end; j++) {
      const fraction = timed ? (moves[j].localTimestamp - first) / (last - first) : (j - start) / (end - start);
      times[j] = times[start] + (times[end] - times[start]) * fraction;
      estimates.add(j);
    }
    i = end - 1;
  }
  return estimates;
}

function hostTiming(moves) {
  const result = Array.isArray(moves) ? moves.map(move => ({ ...move })) : [];
  const times = result.map((move, i) => i && i < result.length - 1 && !Number.isFinite(move.localTimestamp) && !Number.isFinite(move.cubeTimestamp) ? null : move.t);
  for (const i of fillGaps(times, result)) {
    result[i].t = Math.round(times[i]);
    result[i].approximate = true;
  }
  return { moves: result, duration: null, method: 'host' };
}

export function calibrateSolveMoves(moves, hostDuration) {
  const fallback = () => hostTiming(moves);
  if (!Array.isArray(moves) || moves.length < 2) return fallback();
  let previous = -Infinity;
  for (const move of moves) {
    if (Number.isFinite(move.cubeTimestamp)) {
      if (move.cubeTimestamp < previous) return fallback();
      previous = move.cubeTimestamp;
    }
  }
  // A BLE burst can compress the local duration almost to zero. Retain
  // relative cube times, but never treat an uncalibrated span as a PB.
  const base = moves[0].cubeTimestamp;
  const span = moves.at(-1).cubeTimestamp - base;
  if (Number.isFinite(hostDuration) && hostDuration >= 0 && span > 0 &&
      hostDuration < Math.min(100, span * 0.4) &&
      moves.every(m => Number.isFinite(m.cubeTimestamp))) {
    if (span >= 40 && span <= Math.min(60000, moves.length * 1500)) {
      return { duration: Math.round(span), method: 'cube-estimate', uncertain: true,
        moves: moves.map(m => ({ ...m, t: Math.round(m.cubeTimestamp - base), approximate: true })) };
    }
    return { ...fallback(), uncertain: true };
  }
  const pairs = moves.filter(move => Number.isFinite(move.cubeTimestamp) && Number.isFinite(move.localTimestamp));
  if (pairs.length < 3 || pairs.at(-1).cubeTimestamp - pairs[0].cubeTimestamp < 500) return fallback();
  const cubeBase = pairs[0].cubeTimestamp, hostBase = pairs[0].localTimestamp;
  const x = pairs.map(move => move.cubeTimestamp - cubeBase);
  const y = pairs.map(move => move.localTimestamp - hostBase);
  const meanX = x.reduce((sum, n) => sum + n, 0) / x.length;
  const meanY = y.reduce((sum, n) => sum + n, 0) / y.length;
  const denominator = x.reduce((sum, n) => sum + (n - meanX) ** 2, 0);
  if (!(denominator > 0)) return fallback();
  const slope = x.reduce((sum, n, i) => sum + (n - meanX) * (y[i] - meanY), 0) / denominator;
  if (!Number.isFinite(slope) || slope < 0.8 || slope > 1.2) return fallback();
  const intercept = meanY - slope * meanX;
  const residuals = x.map((n, i) => Math.abs(y[i] - (intercept + slope * n))).sort((a, b) => a - b);
  if (residuals[Math.floor(residuals.length / 2)] > 100) return fallback();
  const cubeTimes = moves.map(move => Number.isFinite(move.cubeTimestamp) ? move.cubeTimestamp : null);
  const missingStart = cubeTimes[0] === null, missingEnd = cubeTimes.at(-1) === null;
  // Missing end points cannot reveal the true duration. Keep the host
  // boundaries and still use measured cube intervals for the interior.
  const firstCube = missingStart ? cubeBase - pairs[0].t / slope : cubeTimes[0];
  const duration = missingStart || missingEnd ? hostDuration : Math.round((cubeTimes.at(-1) - firstCube) * slope);
  if (!(duration > 0)) return fallback();
  if (Number.isFinite(hostDuration) && hostDuration > 0 && Math.abs(duration - hostDuration) > Math.max(500, hostDuration * 0.2)) return fallback();
  if (missingStart) cubeTimes[0] = firstCube;
  if (missingStart || missingEnd) cubeTimes[cubeTimes.length - 1] = firstCube + duration / slope;
  const interpolated = fillGaps(cubeTimes, moves);
  if (missingStart) interpolated.add(0);
  if (missingEnd) interpolated.add(moves.length - 1);
  let lastTime = 0;
  const refined = moves.map((move, index) => {
    const t = Math.max(lastTime, Math.min(duration, Math.round((cubeTimes[index] - firstCube) * slope)));
    lastTime = t;
    const result = { ...move, t };
    if (interpolated.has(index)) result.approximate = true;
    else delete result.approximate;
    return result;
  });
  return { moves: refined, duration, method: 'cube-calibrated' };
}
