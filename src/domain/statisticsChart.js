import { effectiveTime } from './statistics.js';

export function zoomChartView(length, zoom, offset, factor, anchor = 0.5) {
  if (length < 2 || !Number.isFinite(factor) || factor <= 0) return { zoom: 1, offset: 1 };
  const maxZoom = Math.max(1, length / 2);
  const previousZoom = Math.max(1, Math.min(maxZoom, zoom));
  const nextZoom = Math.max(1, Math.min(maxZoom, previousZoom * factor));
  const before = Math.min(length, Math.max(2, Math.ceil(length / previousZoom)));
  const after = Math.min(length, Math.max(2, Math.ceil(length / nextZoom)));
  const fraction = Math.max(0, Math.min(1, anchor));
  const oldStart = Math.round(Math.max(0, Math.min(1, offset)) * (length - before));
  const newStart = oldStart + fraction * (before - 1) - fraction * (after - 1);
  const available = length - after;
  return { zoom: nextZoom, offset: available ? Math.max(0, Math.min(1, newStart / available)) : 1 };
}

export function chartEntries(solves, count, metric = 'single', source = 'all') {
  const windowSize = { ao5: 5, ao12: 12, ao50: 50, ao100: 100 }[metric] || 1;
  const limit = count === 'all' ? solves.length : Math.max(0, Math.floor(Number(count)) || 0);
  if (!limit) return [];
  const history = [];
  for (let index = 0; index < solves.length && history.length < limit + windowSize - 1; index++) {
    const solve = solves[index];
    if (source !== 'all' && Boolean(solve.manual) !== (source === 'manual')) continue;
    const time = effectiveTime(solve);
    const valid = solve.time != null && solve.time !== '' && Number.isFinite(Number(solve.time)) && Number(solve.time) > 0;
    history.push({ solve, number: solves.length - index, time: !solve.dnf && valid ? time : null, status: solve.dnf ? 'dnf' : valid ? 'valid' : 'unavailable' });
  }
  history.reverse();
  const entries = windowSize === 1 ? history : history.map((entry, index) => {
    if (index + 1 < windowSize) return { ...entry, time: null, status: 'unavailable' };
    const window = history.slice(index + 1 - windowSize, index + 1);
    if (window.some(item => item.status === 'unavailable')) return { ...entry, time: null, status: 'unavailable' };
    const trim = Math.ceil(windowSize * 0.05);
    if (window.filter(item => item.status === 'dnf').length > trim) return { ...entry, time: null, status: 'dnf' };
    const values = window.map(item => item.status === 'dnf' ? Infinity : item.time).sort((a, b) => a - b).slice(trim, windowSize - trim);
    return { ...entry, time: values.reduce((sum, value) => sum + value, 0) / values.length, status: 'valid' };
  });
  return entries.slice(-limit);
}

export function chartGeometry(entries) {
  const times = entries.map(entry => entry.time).filter(Number.isFinite);
  if (!times.length) return { points: entries.map((entry, index) => ({ ...entry, x: entries.length === 1 ? 300 : index * 600 / (entries.length - 1), y: 8 })), segments: [], min: 0, max: 0 };
  const { low, high } = times.reduce((range, time) => ({ low: Math.min(range.low, time), high: Math.max(range.high, time) }), { low: Infinity, high: -Infinity });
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
