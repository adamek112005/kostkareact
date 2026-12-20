import { inUse } from './algorithmPreferences.js';
import { algorithmKey } from './algorithmUsage.js';
import { levelFor } from './mastery.js';

const byId = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const normalize = text => String(text).toLowerCase().replace(/[^a-z0-9]/g, '');

export function libraryStats(solves, set) {
  const stats = new Map();
  if (set !== 'OLL' && set !== 'PLL') return stats;
  for (const solve of solves) {
    if (solve.dnf || solve.manual) continue;
    const entry = solve.cases?.[set === 'OLL' ? 'o' : 'p'];
    if (!Array.isArray(entry) || entry[0] == null || entry[0] === 'skip') continue;
    const key = String(entry[0]);
    const row = stats.get(key) || { count: 0, timed: 0, sum: 0 };
    row.count++;
    const ms = Number(entry[1]);
    if (Number.isFinite(ms) && ms > 0 && !solve.timingApproximate &&
        !(Array.isArray(solve.moves) && solve.moves.some(move => move?.approximate))) {
      row.sum += ms;
      row.timed++;
      row.mean = row.sum / row.timed;
    }
    stats.set(key, row);
  }
  return stats;
}

export function browseCases(items, set, stats, mastery, { query, group, level, sort, seen, used }, preferences) {
  const needle = normalize(query);
  const sequence = set !== 'F2L' && /\s/.test(query?.trim()) ? algorithmKey(query.trim(), set) : null;
  const rows = items.filter(item => {
    if (used && !item.algs.some(alg => inUse(preferences, set, item, alg))) return false;
    if (group && item.group !== group) return false;
    if (seen && stats.has(String(item.id)) !== (seen === 'yes')) return false;
    if (level !== 'All' && (!mastery || levelFor(mastery[set + item.id]) !== level)) return false;
    const id = item.advanced ? item.name : set + item.id;
    const aliases = [id, item.name, item.group, set + item.name];
    if (set === 'PLL') aliases.push(item.id + ' perm', 'PLL ' + item.id + ' perm');
    return !needle || aliases.some(value => value && normalize(value).includes(needle)) ||
      Boolean(sequence && item.algs?.some(alg => algorithmKey(alg, set) === sequence));
  });
  const metric = item => {
    const row = stats.get(String(item.id));
    if (sort.startsWith('time')) return row?.mean;
    if (sort.startsWith('count')) return row?.count ?? 0;
    return item.advanced ? item.name : item.id;
  };
  return rows.sort((a,b) => {
    const x = metric(a), y = metric(b);
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    const order = sort.startsWith('id') ? byId.compare(x,y) : x - y;
    return sort.endsWith('Desc') ? -order : order;
  });
}
