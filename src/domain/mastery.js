import { createUsageMatcher, USAGE_VERSION } from './algorithmUsage.js';
import { libraryCases } from './libraryCases.js';
import { cachedCases, getCaseCache } from './caseCache.js';

import { levels, preferenceKey } from './algorithmPreferences.js';
export { levels };
export const levelFor = count => levels.includes(count) ? count : count >= 5 ? 'Learned' : count > 0 ? 'Learning' : 'Unknown';
const tracked = ['OLL','PLL'];
const matchers = new Map();
const tasks = new WeakMap();
const cacheKey = 'mastery-v3';

export function loadMastery(solves, cache) {
  if (!tasks.has(solves)) tasks.set(solves, collectMastery(solves, cache).catch(error => {
    tasks.delete(solves);
    throw error;
  }));
  return tasks.get(solves);
}

export function countMatches(counts, stages, evidence) {
  for (const set of tracked) {
    const stage = stages?.find(s => s.set === set);
    if (!stage?.key) continue;
    const item = libraryCases[set].find(c => c.id === stage.caseId);
    if (!item) continue;
    const key = set + item.id;
    if (!matchers.has(key)) matchers.set(key, createUsageMatcher(set, item));
    // Equivalent variants can match the same sequence. Count that solve once.
    const hits = matchers.get(key)([stage]);
    if (stage.matches?.length || hits.some(Boolean)) counts[key] = (counts[key] || 0) + 1;
    // Use the unfiltered matcher so a preference cannot confirm itself.
    if (evidence && stage.matches?.length === 1 && hits.filter(Boolean).length === 1) {
      const variant = preferenceKey(set, item.id, item.algs[hits.indexOf(1)]);
      evidence.set(variant, (evidence.get(variant) || 0) + 1);
    }
  }
}

export function levelTotals(set, counts) {
  const totals = { Learned: 0, Learning: 0, Unknown: 0 };
  for (const item of libraryCases[set]) totals[levelFor(counts[set + item.id])]++;
  return totals;
}

export async function recheckCase(solves, set, id, cache, onProgress = () => {}) {
  if (set !== 'OLL' && set !== 'PLL') return null;
  const field = set === 'OLL' ? 'o' : 'p';
  const counts = {};
  let checked = 0, failed = 0;
  for (let i = 0; i < solves.length; i += 12) {
    await Promise.all(solves.slice(i, i + 12).map(async solve => {
      if (solve.manual || solve.dnf || !solve.scramble || !solve.moves?.length) return;
      try {
        const known = (solve.cases || cachedCases(getCaseCache(), solve))?.[field]?.[0];
        if (known != null && String(known) !== String(id)) return;
        const stages = await cache.usageStages(solve, true);
        const stage = stages?.find(row => row.set === set && String(row.caseId) === String(id));
        if (!stage) return;
        checked++;
        countMatches(counts, [stage]);
      } catch { failed++; }
    }));
    if (i % 120 === 0) onProgress(Math.min(i + 12, solves.length));
    if (i + 12 < solves.length) await new Promise(resolve => setTimeout(resolve, 0));
  }
  // Invalidate only the derived total, never the saved solves.
  await cache.writeDerived(cacheKey, null, {});
  tasks.delete(solves);
  return { checked, matched: counts[set + id] || 0, failed };
}

const catalog = tracked.map(set => libraryCases[set].map(c => [c.id, c.algs]));
export async function collectMastery(solves, cache) {
  const rows = solves.filter(s => !s.dnf && !s.manual && s.scramble && s.moves?.length);
  const input = [USAGE_VERSION, catalog, rows];
  const saved = await cache.readDerived(cacheKey, input);
  if (saved.hit) return saved.value;
  const counts = {};
  const evidence = new Map();
  for (let i = 0; i < rows.length; i += 24) {
    const batch = await Promise.all(rows.slice(i, i + 24).map(s => cache.usageStages(s)));
    for (const stages of batch) countMatches(counts, stages, evidence);
    if (i + 24 < rows.length) await new Promise(resolve => setTimeout(resolve, 0));
  }
  const detected = [];
  for (const [variant, hits] of evidence) {
    const [set, id] = variant.split(':');
    if (hits >= 3 && hits === counts[set + id]) detected.push(variant);
  }
  if (detected.length) counts.autoUsed = detected;
  void cache.writeDerived(cacheKey, input, counts);
  return counts;
}
