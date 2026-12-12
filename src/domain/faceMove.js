// Normalize a face, wide or slice turn without changing its layer.
export function normalizeFaceMove(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^([URFDLB]w|[URFDLBurfdlbMESmes])([123])?(')?$/);
  if (!match) return null;
  const raw = match[1];
  const face = raw.length === 2 ? raw[0].toLowerCase() : /[mes]/.test(raw) ? raw.toUpperCase() : raw;
  let turns = Number(match[2] || 1);
  if (match[3]) turns = (4 - turns) % 4;
  return face + (turns === 1 ? '' : turns === 2 ? '2' : "'");
}
