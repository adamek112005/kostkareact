import { effectiveTime } from './statistics.js';

export function chartEntries(solves, count) {
  return solves.slice(0, count === 'all' ? solves.length : count).map((solve, index) => {
    const time = effectiveTime(solve);
    return { solve, number: solves.length - index, time: !solve.dnf && Number.isFinite(time) && time > 0 ? time : null };
  }).reverse();
}

export function chartGeometry(entries) {
  const times = entries.map(entry => entry.time).filter(Number.isFinite);
  if (!times.length) return { points: entries.map((entry, index) => ({ ...entry, x: entries.length === 1 ? 300 : index * 600 / (entries.length - 1), y: 8 })), segments: [], min: 0, max: 0 };
  const low = Math.min(...times), high = Math.max(...times);
  const pad = Math.max((high - low) * 0.15, 0.5);
  const min = Math.max(0, low - pad), max = high + pad;
  const points = entries.map((entry, index) => ({ ...entry, x: entries.length === 1 ? 300 : index * 600 / (entries.length - 1), y: entry.time === null ? 8 : 150 - (entry.time - min) * 140 / (max - min) }));
  const segments = [];
  let segment = [];
  for (const point of points) {
    if (point.time === null) { if (segment.length) segments.push(segment); segment = []; }
    else segment.push(point);
  }
  if (segment.length) segments.push(segment);
  return { points, segments, min, max };
}
