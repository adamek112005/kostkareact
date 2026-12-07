import { effectiveTime, formatTime, trimmedMean } from './statistics.js';

export function getSummarySelections(solves) {
  const entries = solves.map((solve, index) => ({ solve, index }));
  const best = entries.reduce((winner, entry) => {
    const time = entry.solve.dnf ? Infinity : effectiveTime(entry.solve);
    return Number.isFinite(time) && (!winner || time < winner.time) ? { ...entry, time } : winner;
  }, null);
  const result = { Best: { value: best ? formatTime(best.time) : '—', items: best ? [best] : [] } };

  for (const count of [5, 12, 50]) {
    const items = entries.slice(0, count);
    const enough = items.length === count;
    const excluded = new Set();
    if (enough) {
      const sorted = items.map(entry => ({ ...entry, time: entry.solve.dnf ? Infinity : effectiveTime(entry.solve) }))
        .sort((a, b) => a.time === b.time ? a.index - b.index : a.time - b.time);
      const trim = Math.ceil(count * .05);
      for (const item of [...sorted.slice(0, trim), ...sorted.slice(-trim)]) excluded.add(item.index);
    }
    result[`ao${count}`] = {
      value: trimmedMean(solves, count),
      items: items.map(entry => ({ ...entry, excluded: excluded.has(entry.index) })),
      needed: enough ? 0 : count - items.length,
    };
  }
  return result;
}
