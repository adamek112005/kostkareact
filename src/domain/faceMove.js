// Normalize a single face or slice turn into the notation used by the engine.
export function normalizeFaceMove(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^([URFDLBMES])([123])?(')?$/i);
  if (!match) return null;
  const face = match[1].toUpperCase();
  let turns = Number(match[2] || 1);
  if (match[3]) turns = (4 - turns) % 4;
  return face + (turns === 1 ? '' : turns === 2 ? '2' : "'");
}
