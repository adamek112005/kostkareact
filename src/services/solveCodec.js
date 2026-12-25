import { NEW_SOLVE_MOVE_FORMAT } from '../domain/newSolveMoves.js';
import { packBinaryMoves, unpackBinaryMoves } from './binarySolveMoves.js';

// Only known, plain move objects are packed. Other historical or future
// representations are preserved verbatim so no metadata is discarded.
const FIELDS = ['m', 't', 'localTimestamp', 'cubeTimestamp', 'approximate'];
const MARKER = '__cubert_compact_moves_v1';
const DELTA_MARKER = '__cubert_compact_moves_v2';
const PENDING_REF = '__cubert_pending_solve_ref_v1';
const BINARY_MARKER = '__cubert_binary_moves_v1';

export function equalPlainData(a, b, seen = new WeakMap()) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && a.length !== b.length) return false;
  if ((!Array.isArray(a) && Object.getPrototypeOf(a) !== Object.prototype) || (!Array.isArray(b) && Object.getPrototypeOf(b) !== Object.prototype)) return false;
  if (seen.has(a)) return seen.get(a) === b;
  seen.set(a, b);
  const ak = Object.keys(a), bk = Object.keys(b);
  return ak.length === bk.length && ak.every(key => Object.hasOwn(b, key) && equalPlainData(a[key], b[key], seen));
}

export function encodeSolve(solve) {
  if (solve?.moveFormat === NEW_SOLVE_MOVE_FORMAT && Array.isArray(solve.moves) && solve.moves.every(move => move && !Array.isArray(move) && typeof move === 'object' && typeof move.m === 'string' && Number.isFinite(move.t) && move.t >= 0 && Object.keys(move).every(key => ['m', 't', 'approximate', 'simultaneousWithNext', 'simultaneousWithSecondNext'].includes(key)) && (move.approximate === undefined || move.approximate === true) && (move.simultaneousWithNext === undefined || typeof move.simultaneousWithNext === 'boolean') && (move.simultaneousWithSecondNext === undefined || typeof move.simultaneousWithSecondNext === 'boolean'))) {
    const moves = solve.moves.map(move => {
      const row = [move.m, move.t];
      if (move.approximate || typeof move.simultaneousWithNext === 'boolean' || typeof move.simultaneousWithSecondNext === 'boolean') row.push(Boolean(move.approximate));
      if (typeof move.simultaneousWithNext === 'boolean' || typeof move.simultaneousWithSecondNext === 'boolean') row.push(move.simultaneousWithNext ?? null);
      if (typeof move.simultaneousWithSecondNext === 'boolean') row.push(move.simultaneousWithSecondNext);
      return row;
    });
    return { ...solve, moves };
  }
  if (!solve || typeof solve !== 'object' || !Array.isArray(solve.moves) || solve.moves.length < 2) return solve;
  const rows = [];
  for (const move of solve.moves) {
    if (!move || typeof move !== 'object' || Array.isArray(move) || Object.getPrototypeOf(move) !== Object.prototype ||
        typeof move.m !== 'string' || Object.keys(move).some(key => !FIELDS.includes(key)) ||
        FIELDS.some(key => Object.hasOwn(move, key) && (move[key] === undefined || (typeof move[key] === 'number' && !Number.isFinite(move[key])))) ||
        FIELDS.some(key => Object.hasOwn(move, key) && move[key] !== null && !['string', 'number', 'boolean'].includes(typeof move[key]))) return solve;
    let mask = 0;
    const values = [];
    FIELDS.forEach((key, index) => { if (Object.hasOwn(move, key)) { mask |= 1 << index; values.push(move[key]); } });
    rows.push([mask, ...values]);
  }
  const packed = { [MARKER]: rows };
  // Integer clock values can be delta-coded exactly. Fractional values remain
  // untouched: floating-point subtraction/addition is not always reversible.
  let deltaMask = 0;
  for (const index of [1, 2, 3]) {
    let previous = 0, safe = true;
    for (const move of solve.moves) {
      const value = move[FIELDS[index]];
      if (!Object.hasOwn(move, FIELDS[index]) || value === null) continue;
      if (!Number.isSafeInteger(value) || Object.is(value, -0) || !Number.isSafeInteger(value - previous)) { safe = false; break; }
      previous = value;
    }
    if (safe) deltaMask |= 1 << index;
  }
  const previous = [0, 0, 0, 0, 0];
  const deltaRows = rows.map(row => {
    const next = [row[0]];
    let offset = 1;
    FIELDS.forEach((key, index) => {
      if (!(row[0] & (1 << index))) return;
      const value = row[offset++];
      if ((deltaMask & (1 << index)) && value !== null) { next.push(value - previous[index]); previous[index] = value; }
      else next.push(value);
    });
    return next;
  });
  const deltaPacked = { [DELTA_MARKER]: { mask: deltaMask, rows: deltaRows } };
  const candidate = JSON.stringify(deltaPacked).length < JSON.stringify(packed).length ? deltaPacked : packed;
  if (JSON.stringify(candidate).length >= JSON.stringify(solve.moves).length) return solve;
  const result = { ...solve, moves: candidate };
  if (!equalPlainData(decodeSolve(result), solve)) throw new Error('Could not verify compressed move data.');
  return result;
}

export function decodeSolve(solve) {
  const packed = solve?.moves;
  if (packed && !Array.isArray(packed) && typeof packed === 'object' && Object.hasOwn(packed, BINARY_MARKER)) {
    if (solve.moveFormat !== NEW_SOLVE_MOVE_FORMAT || Object.keys(packed).length !== 1) throw new Error('Invalid compressed move data.');
    return { ...solve, moves: unpackBinaryMoves(packed[BINARY_MARKER]) };
  }
  if (solve?.moveFormat === NEW_SOLVE_MOVE_FORMAT && Array.isArray(packed) && packed.some(Array.isArray)) {
    const moves = packed.map(row => {
      if (!Array.isArray(row) || row.length < 2 || row.length > 5 || typeof row[0] !== 'string' || !Number.isFinite(row[1]) || row[1] < 0 || (row.length >= 3 && typeof row[2] !== 'boolean') || (row.length >= 4 && row[3] !== null && typeof row[3] !== 'boolean') || (row.length === 5 && typeof row[4] !== 'boolean')) throw new Error('Invalid timed move data.');
      return { m: row[0], t: row[1], ...(row[2] ? { approximate: true } : {}), ...(typeof row[3] === 'boolean' ? { simultaneousWithNext: row[3] } : {}), ...(row.length === 5 ? { simultaneousWithSecondNext: row[4] } : {}) };
    });
    return { ...solve, moves };
  }
  if (!packed || typeof packed !== 'object' || Array.isArray(packed) || (!Object.hasOwn(packed, MARKER) && !Object.hasOwn(packed, DELTA_MARKER))) return solve;
  const delta = Object.hasOwn(packed, DELTA_MARKER) ? packed[DELTA_MARKER] : null;
  if (delta && (!Number.isInteger(delta.mask) || delta.mask < 0 || delta.mask > 14 || (delta.mask & ~14) !== 0)) throw new Error('Invalid compressed move data.');
  const rows = delta ? delta.rows : packed[MARKER];
  if (Object.keys(packed).length !== 1 || !Array.isArray(rows)) throw new Error('Invalid compressed move data.');
  const previous = [0, 0, 0, 0, 0];
  const moves = rows.map(row => {
    if (!Array.isArray(row) || !Number.isInteger(row[0]) || row[0] < 1 || row[0] >= (1 << FIELDS.length) || !(row[0] & 1)) throw new Error('Invalid compressed move data.');
    const move = {};
    let offset = 1;
    FIELDS.forEach((key, index) => {
      if (!(row[0] & (1 << index))) return;
      let value = row[offset++];
      if (delta && (delta.mask & (1 << index)) && value !== null) {
        if (!Number.isSafeInteger(value) || !Number.isSafeInteger(previous[index] + value)) throw new Error('Invalid compressed move data.');
        value += previous[index]; previous[index] = value;
      }
      move[key] = value;
    });
    if (offset !== row.length || typeof move.m !== 'string') throw new Error('Invalid compressed move data.');
    return move;
  });
  return { ...solve, moves };
}

// Used only for IndexedDB; exports remain normal, portable JSON. Never round a
// timestamp or drop an unknown field, and verify every encoded record.
export function encodeStoredSolve(solve) {
  const regular = encodeSolve(solve);
  if (solve?.moveFormat !== NEW_SOLVE_MOVE_FORMAT || regular === solve || !Array.isArray(regular.moves) || !solve.moves.length) return regular;
  const binary = packBinaryMoves(solve.moves);
  if (!binary || binary.data.byteLength + 64 >= JSON.stringify(regular.moves).length) return regular;
  const result = { ...solve, moves: { [BINARY_MARKER]: binary } };
  if (!equalPlainData(decodeSolve(result), solve)) throw new Error('Could not verify compressed move data.');
  return result;
}

export const encodeSolves = solves => solves.map(encodeSolve);
export const decodeSolves = solves => solves.map(decodeSolve);

export function encodeAccountState(state, { includeSolves = true } = {}) {
  if (!state || typeof state !== 'object') return state;
  const byId = new Map((state.solves || []).map(solve => [String(solve.id), solve]));
  const pending = state.pending && Object.fromEntries(Object.entries(state.pending).map(([id, entry]) => {
    if (!entry?.solve) return [id, entry];
    const current = byId.get(String(entry.solve.id));
    if (current && !Object.hasOwn(entry, PENDING_REF) && equalPlainData(current, entry.solve)) {
      const { solve, ...rest } = entry;
      return [id, { ...rest, [PENDING_REF]: String(solve.id) }];
    }
    return [id, { ...entry, solve: encodeSolve(entry.solve) }];
  }));
  return { ...state, ...(includeSolves && Array.isArray(state.solves) ? { solves: encodeSolves(state.solves) } : {}), ...(pending ? { pending } : {}) };
}

export function decodeAccountState(state) {
  if (!state || typeof state !== 'object') return state;
  const solves = Array.isArray(state.solves) ? decodeSolves(state.solves) : state.solves;
  const byId = new Map((solves || []).map(solve => [String(solve.id), solve]));
  const pending = state.pending && Object.fromEntries(Object.entries(state.pending).map(([id, entry]) => {
    if (entry && Object.hasOwn(entry, PENDING_REF) && !Object.hasOwn(entry, 'solve')) {
      const solve = byId.get(entry[PENDING_REF]);
      if (!solve) throw new Error('Invalid pending solve reference.');
      const { [PENDING_REF]: unused, ...rest } = entry;
      return [id, { ...rest, solve }];
    }
    return [id, entry?.solve ? { ...entry, solve: decodeSolve(entry.solve) } : entry];
  }));
  return { ...state, ...(Array.isArray(state.solves) ? { solves } : {}), ...(pending ? { pending } : {}) };
}

export function accountStateNeedsCompaction(raw, decoded) {
  if ((raw.solves || []).some(solve => encodeSolve(solve) !== solve)) return true;
  if (!raw.pending) return false;
  const optimized = encodeAccountState(decoded);
  return Object.entries(raw.pending).some(([id, entry]) => entry?.solve &&
    (encodeSolve(entry.solve) !== entry.solve || Object.hasOwn(optimized.pending[id] || {}, PENDING_REF)));
}
