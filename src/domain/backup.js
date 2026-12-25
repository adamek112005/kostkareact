import { recentDate } from './recentColumns.js';
import { puzzleOf, sessionOf } from './sessions.js';
import { normalizePreferences } from './algorithmPreferences.js';
import { decodeSolve, encodeSolve } from '../services/solveCodec.js';
import { NEW_SOLVE_MOVE_FORMAT } from './newSolveMoves.js';

const FORMAT = 'smart-cube-timer-backup';
const VERSION = 1;

export function exportBackup(solves, preferences, sessions) {
  const algorithms = normalizePreferences(preferences);
  const extra = Object.keys(algorithms).length ? `  "algorithmPreferences": ${JSON.stringify(algorithms)},\n` : '';
  const rows = solves.map(solve => JSON.stringify(solve?.moveFormat === NEW_SOLVE_MOVE_FORMAT ? encodeSolve(solve) : solve) ?? 'null');
  const items = rows.length ? `\n    ${rows.join(',\n    ')}\n  ` : '';
  return `{\n  "format": ${JSON.stringify(FORMAT)},\n  "version": ${VERSION},\n  "exportedAt": ${JSON.stringify(new Date().toISOString())},\n${extra}${sessions ? '  "sessions": '+JSON.stringify(sessions)+',\n' : ''}  "solves": [${items}]\n}`;
}

export function parseBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('The JSON file is not valid.'); }
  if (!data || data.format !== FORMAT || data.version !== VERSION || !Array.isArray(data.solves)) throw new Error('Unsupported backup format or version.');
  const solves = data.solves.map(decodeSolve);
  for (const solve of solves) {
    const nonnegative = value => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value)) && Number(value) >= 0;
    if (!solve || typeof solve !== 'object' || Array.isArray(solve) || !nonnegative(solve.time) || (solve.moves != null && typeof solve.moves !== 'string' && !Array.isArray(solve.moves))) throw new Error('The backup contains an invalid solve. Nothing was imported.');
    if ((solve.ms != null && !nonnegative(solve.ms)) || (solve.scramble != null && typeof solve.scramble !== 'string') || ['dnf', 'plus2', 'manual'].some(key => solve[key] != null && ![true, false, 0, 1].includes(solve[key])) || ['count', 'tps'].some(key => solve[key] != null && !nonnegative(solve[key]))) throw new Error('The backup contains invalid solve details. Nothing was imported.');
    if (solve.cases != null && (typeof solve.cases !== 'object' || Array.isArray(solve.cases) || ['o', 'p', 'f'].some(key => solve.cases[key] != null && !Array.isArray(solve.cases[key])))) throw new Error('The backup contains invalid case data. Nothing was imported.');
    if (Array.isArray(solve.moves) && solve.moves.some(move => typeof move !== 'string' && (!move || typeof move !== 'object' || typeof move.m !== 'string' || (move.t != null && (!Number.isFinite(move.t) || move.t < 0))))) throw new Error('The backup contains invalid move data. Nothing was imported.');
  }
  return solves;
}

// IDs and derived statistics are excluded: only solve data identifies a possible duplicate.
export function solveFingerprint(solve) {
  const moves = Array.isArray(solve.moves) ? solve.moves.map(move => typeof move === 'string' ? move : [move.m, move.t ?? null]) : String(solve.moves || '').trim().replace(/\s+/g, ' ');
  return JSON.stringify([Number(solve.ms) || Math.round(Number(solve.time) * 1000), String(solve.scramble || '').trim().replace(/\s+/g, ' '), moves, Boolean(solve.dnf), Boolean(solve.plus2), Boolean(solve.manual), puzzleOf(solve)]);
}

export function combineHistory(existing, added, order = 'date') {
  if (!added.length || order === 'append') return [...existing, ...added];
  // Keep undated rows in their original slots and sort only known dates.
  const rows = [...existing, ...added];
  const dated = rows.map(row => ({ row, date: recentDate(row) })).filter(item => item.date);
  const sorted = dated.slice().sort((a,b) => b.date - a.date);
  let i = 0;
  return rows.map(row => dated[i]?.row === row ? sorted[i++].row : row);
}

function importKey(row) {
  const date = recentDate(row)?.getTime();
  // Undated manual attempts have almost no identifying information.
  const weak = !date && !row.source && !row.scramble?.trim() && !row.moves?.length;
  return JSON.stringify([solveFingerprint(row), date, sessionOf(row), row.source,
    row.moves, row.unverifiedTime, row.timingApproximate, row.note, weak ? row.id : null]);
}

export function planBackupImport(incoming, existing, skipDuplicates = true, mergeEdits = false, { preserveOccurrences = false } = {}) {
  const seen = new Map(), conflicts = [], corrections = new Map();
  function remember(row) {
    const key = importKey(row);
    if (!seen.has(key)) seen.set(key, []);
    seen.get(key).push(row);
  }
  existing.forEach(remember);
  const ids = new Set(existing.map(solve => String(solve.id)));
  let nextId = Date.now(), duplicates = 0;
  const imported = [];
  for (const solve of incoming) {
    const matches = seen.get(importKey(solve)) || [];
    const same = matches.find(row => JSON.stringify(row.reconstructionEdits) === JSON.stringify(solve.reconstructionEdits));
    if (same) {
      // A file can contain multiple distinct attempts with identical data. During a
      // restore, each local row accounts for at most one occurrence in the file.
      if (preserveOccurrences) matches.splice(matches.indexOf(same), 1);
      duplicates++;
      if (skipDuplicates) continue;
    } else if (matches.length) {
      const match = matches.find(row => row.id === solve.id && !row.reconstructionEdits && solve.reconstructionEdits && !corrections.has(row.id));
      conflicts.push({ existing: match ?? matches[0], incoming: solve, canMerge: !!match });
      if (mergeEdits && match) {
        corrections.set(match.id, solve.reconstructionEdits);
        if (preserveOccurrences) matches.splice(matches.indexOf(match), 1);
        continue;
      }
    }
    let id = solve.id;
    if ((typeof id !== 'string' && typeof id !== 'number') || String(id).trim() === '' || ids.has(String(id))) {
      while (ids.has(String(nextId))) nextId++;
      id = nextId++;
    }
    ids.add(String(id));
    const candidate = { ...solve, id };
    imported.push(candidate);
    if (!preserveOccurrences) remember(candidate);
  }
  return { imported, duplicates, total: incoming.length, corrections, conflicts };
}
