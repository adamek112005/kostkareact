import { decodeSolve, encodeStoredSolve, equalPlainData } from './solveCodec.js';

// Storage keys are independent of solve IDs: old histories can contain
// duplicates or missing IDs and each entry must still survive migration.
const makeKey = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}-${Math.random()}`;

export function readSolveRecords(store, namespace, keys, done, fail) {
  if (!Array.isArray(keys) || keys.some(key => typeof key !== 'string') || new Set(keys).size !== keys.length) {
    fail(new Error('Invalid solve record index.')); return;
  }
  if (!keys.length) { done([]); return; }
  const entries = new Array(keys.length);
  let remaining = keys.length;
  keys.forEach((key, index) => {
    const request = store.get([namespace, key]);
    request.onsuccess = () => {
      try {
        if (request.result === undefined) throw new Error('A saved solve record is missing.');
        const raw = request.result, solve = decodeSolve(raw);
        if (!solve || typeof solve !== 'object' || Array.isArray(solve)) throw new Error('Unreadable solve record.');
        // Existing timed-pair records can be recompressed without dropping data.
        // Legacy records with raw cube/host clocks keep their original codec.
        let compact;
        if (Array.isArray(raw?.moves) && raw.moves.some(Array.isArray)) {
          const candidate = encodeStoredSolve(solve);
          if (candidate?.moves?.__cubert_binary_moves_v1) compact = candidate;
        }
        entries[index] = { key, solve, ...(compact ? { compact } : {}) };
        if (!--remaining) done(entries);
      } catch (error) { fail(error); }
    };
    request.onerror = () => fail(request.error || new Error('Could not read solve record.'));
  });
}

export function writeSolveRecords(store, namespace, entries, solves, { compactExisting = false } = {}) {
  const identity = new Map(), byId = new Map(), used = new Set(), reserved = new Set(entries.map(entry => entry.key));
  for (const entry of entries) {
    if (entry.solve && typeof entry.solve === 'object') identity.set(entry.solve, entry);
    const id = entry.solve?.id;
    if (id !== undefined && id !== null) {
      const key = `${typeof id}:${String(id)}`;
      if (!byId.has(key)) byId.set(key, []);
      byId.get(key).push(entry);
    }
  }
  const keys = solves.map(solve => {
    // An undefined value cannot be distinguished from an absent IndexedDB key.
    // Refuse the migration instead of committing an unreadable history.
    if (solve === undefined) throw new Error('Invalid undefined solve record.');
    let existing = identity.get(solve);
    if (existing && used.has(existing.key)) existing = undefined;
    if (!existing && solve?.id !== undefined && solve?.id !== null) {
      existing = (byId.get(`${typeof solve.id}:${String(solve.id)}`) || []).find(entry => !used.has(entry.key));
    }
    let key = existing?.key;
    if (key === undefined) {
      do { key = makeKey(); } while (reserved.has(key));
      reserved.add(key);
    }
    used.add(key);
    if (!existing || !equalPlainData(existing.solve, solve)) store.put(encodeStoredSolve(solve), [namespace, key]);
    else if (compactExisting && existing.compact) store.put(existing.compact, [namespace, key]);
    return key;
  });
  for (const entry of entries) if (!used.has(entry.key)) store.delete([namespace, entry.key]);
  return keys;
}
