// Refine a completed solve using a calibrated cube clock. Never modify old solves.
// Host and cube clocks are monotonic within a connection; absent samples remain unknown.
export function calibrateSolveMoves(moves, hostDuration) {
  const fallback = () => ({ moves: Array.isArray(moves) ? moves.map(move => ({ ...move })) : [], duration: null, method: 'host' });
  if (!Array.isArray(moves) || moves.length < 3) return fallback();
  const firstCube = moves[0].cubeTimestamp, lastCube = moves.at(-1).cubeTimestamp;
  if (!Number.isFinite(firstCube) || !Number.isFinite(lastCube) || lastCube <= firstCube) return fallback();
  let previous = -Infinity;
  for (const move of moves) {
    if (Number.isFinite(move.cubeTimestamp)) {
      if (move.cubeTimestamp < previous) return fallback();
      previous = move.cubeTimestamp;
    }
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
  const duration = Math.round((lastCube - firstCube) * slope);
  if (!(duration > 0)) return fallback();
  if (Number.isFinite(hostDuration) && hostDuration > 0 && Math.abs(duration - hostDuration) > Math.max(500, hostDuration * 0.2)) return fallback();
  const cubeTimes = moves.map(move => Number.isFinite(move.cubeTimestamp) ? move.cubeTimestamp : null);
  const interpolated = new Set();
  for (let i = 1; i < cubeTimes.length - 1; i++) {
    if (cubeTimes[i] !== null) continue;
    let next = i + 1;
    while (next < cubeTimes.length && cubeTimes[next] === null) next++;
    if (next >= cubeTimes.length || cubeTimes[i - 1] === null) return fallback();
    const start = i - 1, startCube = cubeTimes[start], endCube = cubeTimes[next];
    const startT = moves[start].t, endT = moves[next].t;
    for (let j = i; j < next; j++) {
      const fallbackT = moves[j].t;
      const fraction = Number.isFinite(fallbackT) && Number.isFinite(startT) && Number.isFinite(endT) && endT > startT
        ? Math.max(0, Math.min(1, (fallbackT - startT) / (endT - startT))) : (j - start) / (next - start);
      cubeTimes[j] = startCube + (endCube - startCube) * fraction;
      interpolated.add(j);
    }
    i = next - 1;
  }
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
