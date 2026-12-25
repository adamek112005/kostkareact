import { decodeAccountState, decodeSolve, equalPlainData } from './solveCodec.js';
import { parseBackup, exportBackup } from '../domain/backup.js';

const fresh = () => globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random();

// Run on the current transaction's data, never on a stale React snapshot.
export function uniqueIds(rows) {
  const reserved = new Set(rows.map(s => String(s.id))), seen = new Set();
  let changed = false;
  const solves = rows.map(row => {
    const key = String(row.id);
    if ((typeof row.id === 'string' && key.trim() || Number.isFinite(row.id)) && !seen.has(key)) {
      seen.add(key);
      return row;
    }
    changed = true;
    let id;
    do { id = fresh(); } while (reserved.has(id));
    reserved.add(id);
    return { ...row, ...(row.id != null ? { legacyId: row.legacyId ?? row.id } : {}), id };
  });
  return changed ? solves : rows;
}

export function changeOne(rows, { type, id, solve, change }) {
  const at = rows.findIndex(row => String(row.id) === String(id));
  if (at >= 0 && rows.some((row, i) => i !== at && String(row.id) === String(id))) throw new Error('Ambiguous result ID.');
  if (type === 'add') {
    if (at === -1) return { solves: [solve, ...rows], at };
    // Only the very same attempt can be retried under this ID.
    const { __cube_order, __cube_clock, ...stored } = rows[at];
    if (equalPlainData(stored, solve)) return { solves: rows, unchanged: true };
    throw new Error('This ID belongs to another result.');
  }
  if (at < 0 || rows[at].id !== id) throw new Error('Result no longer available.');
  const solves = rows.slice();
  if (type === 'remove') solves.splice(at, 1);
  else if (type === 'update') solves[at] = { ...rows[at], ...change, id };
  else throw new Error('Unknown history operation.');
  return { solves, at };
}

// An unreadable index must never cause the app to create an empty history.
export async function inspectHistory(db, namespace, expectedBackup) {
  const guest = namespace === null;
  const bucket = guest ? 'history' : 'accounts';
  const ns = guest ? 'guest' : String(namespace);
  const indexKey = guest ? 'solve_record_keys_v2' : namespace;
  const field = '__cubert_solve_keys_v2';
  return new Promise((resolve, reject) => {
    const tx = db.transaction([bucket, 'solve_records'], expectedBackup ? 'readwrite' : 'readonly');
    const store = tx.objectStore(bucket);
    const meta = store.get(indexKey);
    const cursor = tx.objectStore('solve_records').openCursor();
    const found = new Map(), damaged = [];
    let snapshot, failure;
    tx.onabort = () => reject(failure || tx.error || new Error('Unable to inspect history.'));
    tx.oncomplete = () => resolve(snapshot);
    cursor.onsuccess = () => {
      const current = cursor.result;
      if (current) {
        const [owner, key] = Array.isArray(current.key) ? current.key : [];
        if (owner === ns) {
          try {
            const row = decodeSolve(current.value);
            if (typeof key !== 'string' || !row || typeof row !== 'object' || Array.isArray(row) || row.time == null || !Number.isFinite(Number(row.time))) throw new Error();
            found.set(key, row);
          } catch { damaged.push(key); }
        }
        current.continue();
        return;
      }
      try {
        const raw = guest ? meta.result : meta.result?.[field];
        if (raw === undefined && !found.size) throw new Error('No current record index to repair.');
        const indexed = new Set(Array.isArray(raw) ? raw : []);
        const keys = [...indexed].filter(key => found.has(key));
        for (const key of found.keys()) if (!indexed.has(key)) keys.push(key);
        const solves = keys.map(key => found.get(key));
        const missing = [...indexed].filter(key => !found.has(key));
        snapshot = { solves, recovery: { index: raw, missing, damaged, keys } };
        if (expectedBackup) {
          const saved = JSON.parse(expectedBackup);
          if (!keys.length || !equalPlainData(saved.recovery, snapshot.recovery) ||
              !equalPlainData(parseBackup(expectedBackup), parseBackup(exportBackup(solves)))) {
            throw new Error('Select the matching recovery export. The history must still match it.');
          }
          // Retain quarantined records, raw metadata and pending transfers.
          store.put(meta.result, ['before-repair', ns, fresh()]);
          if (guest) {
            store.put(keys, indexKey);
            store.put(fresh(), 'solve_revision');
          } else {
            decodeAccountState({ ...meta.result, solves });
            store.put({ ...meta.result, [field]: keys, revision: fresh() }, indexKey);
          }
        }
      } catch (error) { failure = error; tx.abort(); }
    };
  });
}
