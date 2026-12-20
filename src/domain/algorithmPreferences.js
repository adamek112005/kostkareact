// Distinct variants can produce identical sensor sequences.
export const preferenceKey = (set, id, alg) => [set, id, alg.trim().replace(/\s+/g, ' ')].join(':');
export const levels = ['Learned', 'Learning', 'Unknown'];
export const caseLevelKey = (set, id) => set + ':' + id + ':case';

export function normalizePreferences(input) {
  const result = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return result;
  let count = 0;
  for (const [key, entry] of Object.entries(input)) {
    if (key.length > 512 || !/^(OLL|PLL|F2L):[\w-]{1,48}:[^:\r\n]+$/.test(key)) continue;
    const isCase = key.endsWith(':case');
    const level = levels.includes(entry?.level) || (isCase && entry?.level === 'Automatic') ? entry.level : null;
    const used = !isCase && entry?.used === true && !entry?.automatic;
    const excluded = !isCase && !used && entry?.excluded === true;
    if (!level && !used && !excluded) continue;
    result[key] = { level, used, ...(excluded && { excluded:true }) };
    if (++count >= 2000) break;
  }
  return result;
}

export function manualLevel(prefs, set, item) {
  const override = prefs[caseLevelKey(set, item.id)]?.level;
  if (override) return levels.includes(override) ? override : undefined;
  // Older profiles stored one level per variant. Keep those entries intact
  // for exports, including when the user explicitly returns to Automatic.
  return levels.find(level => item.algs.some(alg => prefs[preferenceKey(set, item.id, alg)]?.level === level));
}

export function inUse(prefs, set, item, alg) {
  return Boolean(prefs?.[preferenceKey(set, item.id, alg)]?.used);
}

export function withDetectedVariants(saved, detected) {
  if (!detected?.length) return saved;
  const manual = new Set(Object.keys(saved).filter(key => saved[key].used).map(key => key.slice(0,key.lastIndexOf(':'))));
  const result = { ...saved };
  for (const key of detected) {
    if (manual.has(key.slice(0,key.lastIndexOf(':'))) || saved[key]?.excluded) continue;
    result[key] = { ...saved[key], used:true, automatic:true };
  }
  return result;
}
