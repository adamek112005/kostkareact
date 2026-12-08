import { effectiveTime } from './statistics.js';

export function sortSolveEntries(solves, sortBy, direction) {
  const entries = solves.map((solve, index) => ({ solve, index, number: solves.length - index }));
  function value(entry) {
    const solve = entry.solve;
    if (sortBy === 'index') return entry.number;
    if (sortBy === 'time') return solve.dnf ? Infinity : solve.time == null || solve.time === '' || !Number.isFinite(Number(solve.time)) ? null : effectiveTime(solve);
    if (solve.manual) return null;
    const raw = sortBy === 'moves' ? solve.count : solve.tps;
    return raw == null || raw === '' || !Number.isFinite(Number(raw)) ? null : Number(raw);
  }
  return entries.sort((a, b) => {
    const left = value(a), right = value(b);
    if (left === null || right === null) return left === right ? a.index - b.index : left === null ? 1 : -1;
    if (left === right) return a.index - b.index;
    return (left - right) * (direction === 'asc' ? 1 : -1) || a.index - b.index;
  });
}
