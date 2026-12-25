import { recentDate } from './recentColumns.js';
import { effectiveTime } from './statistics.js';
import { combineLastLayerSteps } from './stepStats.js';
import { fullF2lSummary } from './phaseBreakdown.js';

const stageOrder = ['cross', 'f2l', 'oll', 'pll'];

export function stageSamples(analysis) {
  if (!analysis?.complete) return [];
  const { steps } = combineLastLayerSteps(analysis.result);
  const f2l = fullF2lSummary(steps);
  return stageOrder.map(kind => kind === 'f2l' ? { ...f2l, kind } : steps.find(s => s.kind === kind))
    .filter(s => s?.done && !s.skipped &&
      !s.statsUnavailable && s.time > 0 && [s.time, s.exe, s.rec].every(n => Number.isFinite(n) && n >= 0))
    .map(({ kind, time, rec, exe, caseId }) => ({ kind, time, rec, exe, caseId }));
}

export function averageStages(samples) {
  return stageOrder.map(kind => {
    const rows = samples.filter(s => s.kind === kind);
    const seconds = key => rows.length ? rows.reduce((total, row) => total + row[key], 0) / rows.length / 1000 : null;
    return { kind, count: rows.length, time: seconds('time'), rec: kind === 'cross' ? null : seconds('rec'), exe: seconds('exe') };
  });
}

function validTime(solve) {
  const time = effectiveTime(solve);
  return !solve.unverifiedTime && !solve.dnf && Number(solve.time) > 0 && Number.isFinite(time) ? time : null;
}

function summary(solves) {
  const times = solves.map(validTime).filter(Number.isFinite).sort((a,b) => a-b);
  const n = times.length;
  const mean = n ? times.reduce((a,b) => a+b, 0) / n : null;
  const median = n ? (times[Math.floor((n-1)/2)] + times[Math.floor(n/2)]) / 2 : null;
  const deviation = n > 1 ? Math.sqrt(times.reduce((sum,t) => sum + (t-mean)**2, 0) / n) : null;
  return { attempts: solves.length, completed: n, mean, median, deviation, best: times[0] ?? null,
    dnf: solves.filter(s => s.dnf).length, plus2: solves.filter(s => s.plus2 && !s.dnf).length };
}

export function sessionStats(solves, now = new Date()) {
  const dated = solves.map(s => ({ solve: s, date: recentDate(s) })).filter(row => row.date && row.date <= now);
  const periods = [1,7,30].map(days => {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1);
    return summary(dated.filter(row => row.date >= start).map(row => row.solve));
  });
  return { periods, excluded: solves.length - dated.length };
}

export function distributionStats(solves, limit = Infinity) {
  const times = [];
  for (const solve of solves) {
    const time = validTime(solve);
    if (time !== null) times.push(time);
    if (times.length >= limit) break;
  }
  const count = times.length;
  if (!count) return { count };
  const mean = times.reduce((sum,t) => sum + t, 0) / count;
  const deviation = Math.sqrt(times.reduce((sum,t) => sum + (t-mean)**2, 0) / count);
  if (times.every(t => t === times[0])) return { count, mean, deviation: 0 };
  // Use the displayed cutoffs for counting, including very tightly clustered times.
  const precision = Math.min(12, Math.max(2, Math.ceil(-Math.log10(deviation))));
  const thresholds = [-2,-1,0,1,2].map(k => Number((mean + k*deviation).toFixed(precision)));
  const bins = Array(6).fill(0);
  for (const time of times) {
    const index = thresholds.findIndex(limit => time < limit);
    bins[index < 0 ? 5 : index]++;
  }
  const below = [bins[0], bins[0]+bins[1], bins[0]+bins[1]+bins[2]];
  return { count, mean, deviation, thresholds, bins, below };
}

export function trainingStats(solves) {
  const totals = summary(solves);
  const times = solves.map(validTime).filter(Number.isFinite);
  const slowLimit = totals.median === null ? null : totals.median * 1.2;
  const records = [];
  let best = Infinity;
  // The solve index also orders legacy results without a date.
  for (let i = solves.length - 1; i >= 0; i--) {
    const time = validTime(solves[i]);
    if (time !== null && time < best) {
      records.push({ solve: solves[i], number: solves.length - i });
      best = time;
    }
  }
  return { totals, slowLimit, slow: times.filter(t => t > slowLimit).length,
    records: records.reverse(), comparison: solves.length >= 200
      ? [summary(solves.slice(100,200)), summary(solves.slice(0,100))] : null };
}
