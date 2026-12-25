import { validResult, effectiveTime, formatTime, trimmedMean } from './statistics.js';

export function getSummarySelections(solves) {
  let best = null;
  for (let index = 0; index < solves.length; index++) {
    const solve = solves[index];
    const time = validResult(solve) ? effectiveTime(solve) : Infinity;
    if (Number.isFinite(time) && (!best || time < best.time)) best = { solve, index, time };
  }
  const result = { Best: { value: best ? formatTime(best.time) : '—', items: best ? [best] : [] } };

  for (const count of [5, 12, 50, 100]) {
    const items = solves.slice(0, count).map((solve, index) => ({ solve, index }));
    const enough = items.length === count;
    const excluded = new Map();
    if (enough) {
      const sorted = items.map(entry => ({ ...entry, time: validResult(entry.solve) ? effectiveTime(entry.solve) : Infinity }))
        .sort((a, b) => a.time === b.time ? a.index - b.index : a.time - b.time);
      const trim = Math.ceil(count * .05);
      for (const item of sorted.slice(0, trim)) excluded.set(item.index, 'Fastest');
      for (const item of sorted.slice(-trim)) excluded.set(item.index, 'Slowest');
    }
    result[`ao${count}`] = {
      value: trimmedMean(solves, count),
      items: items.map(entry => ({ ...entry, excluded: excluded.has(entry.index), reason: excluded.get(entry.index) })),
      needed: enough ? 0 : count - items.length,
    };
  }
  return result;
}

// Pending results are a temporary display overlay, never a storage update.
export function withPendingSolve(solves, pending) {
  if (!pending || solves.some(solve => solve.id === pending.id)) return solves;
  return [pending, ...solves];
}
