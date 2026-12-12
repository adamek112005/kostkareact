import { normalizeFaceMove } from './faceMove.js';

// Lowercase outer faces and Rw-style notation represent wide turns.
export function normalizeCubeEventMove(value) {
  if (typeof value !== 'string') return null;
  return normalizeFaceMove(value);
}
