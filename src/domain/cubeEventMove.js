import { normalizeFaceMove } from './faceMove.js';

// Lowercase outer faces represent wide turns, not ordinary outer-face turns.
// Never silently change those into R/L/U/D/F/B.
export function normalizeCubeEventMove(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!/^[URFDLBMESmes](?:[123]'?|')?$/.test(text)) return null;
  return normalizeFaceMove(text);
}
