import { createUsageMatcher } from './algorithmUsage.js';
import { libraryCases } from './libraryCases.js';

export const levels = ['Learned', 'Learning', 'Unknown'];
export const levelFor = count => count >= 5 ? 'Learned' : count > 0 ? 'Learning' : 'Unknown';
const tracked = ['OLL','PLL'];
const matchers = new Map();

export function countMatches(counts, stages) {
  for (const set of tracked) {
    const stage = stages?.find(s => s.set === set);
    if (!stage?.key) continue;
    const item = libraryCases[set].find(c => c.id === stage.caseId);
    if (!item) continue;
    const key = set + item.id;
    if (!matchers.has(key)) matchers.set(key, createUsageMatcher(set, item));
    // Equivalent variants can match the same sequence. Count that solve once.
    if (matchers.get(key)([stage]).some(Boolean)) counts[key] = (counts[key] || 0) + 1;
  }
}

export function levelTotals(set, counts) {
  const totals = { Learned: 0, Learning: 0, Unknown: 0 };
  for (const item of libraryCases[set]) totals[levelFor(counts[set + item.id])]++;
  return totals;
}

const catalog = tracked.map(set => libraryCases[set].map(c => [c.id, c.algs]));
export async function collectMastery(solves, cache) {
  const rows = solves.filter(s => !s.dnf && !s.manual && s.scramble && s.moves?.length);
  const input = [catalog, rows];
  const saved = await cache.readDerived('mastery-v1', input);
  if (saved.hit) return saved.value;
  const counts = {};
  for (let i = 0; i < rows.length; i += 24) {
    const batch = await Promise.all(rows.slice(i, i + 24).map(s => cache.usageStages(s)));
    for (const stages of batch) countMatches(counts, stages);
    if (i + 24 < rows.length) await new Promise(resolve => setTimeout(resolve, 0));
  }
  void cache.writeDerived('mastery-v1', input, counts);
  return counts;
}
