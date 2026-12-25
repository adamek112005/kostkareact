import { inspectHistory, changeOne } from './historySafety.js';
import { encodeStoredSolve, decodeSolves } from './solveCodec.js';
import { readSolveRecords, writeSolveRecords } from './solveRecords.js';

const INDEX = 'solve_record_keys_v2';
const NAMESPACE = 'guest';

// Old array and new records are swapped in a single transaction. If a write
// fails, IndexedDB rolls the entire migration back; localStorage is untouched.
export function createIndexedSolveStorage({ indexedDB = globalThis.indexedDB, storage = globalThis.localStorage, name = 'cube_solve_history_v1' } = {}) {
  let opening, cache;
  const revisionKey = 'solve_revision';
  const revision = () => globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random();
  function open() {
    if (!opening) opening = new Promise((resolve, reject) => {
      if (!indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
      // Older app versions cannot read binary moves. Bump the database version
      // so they fail safely instead of opening and overwriting unfamiliar data.
      const request = indexedDB.open(name, 3);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('history')) db.createObjectStore('history');
        if (!db.objectStoreNames.contains('solve_records')) db.createObjectStore('solve_records');
      };
      request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); opening = null; }; resolve(db); };
      request.onerror = () => reject(request.error || new Error('Could not open history database.'));
      request.onblocked = () => reject(new Error('History database is blocked by another tab.'));
    }).catch(error => { opening = null; throw error; });
    return opening;
  }
  async function mutate(transform, { compactExisting = false, single } = {}) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['history', 'solve_records'], 'readwrite');
      const history = tx.objectStore('history'), records = tx.objectStore('solve_records');
      const version = history.get(revisionKey);
      const request = history.get(INDEX);
      let committed;
      function commitIndex(keys, solves) {
        const stamp = revision();
        history.put(keys, INDEX);
        history.put(stamp, revisionKey);
        committed = { keys, solves, stamp };
      }
      let output, failure;
      const fail = error => { if (!failure) { failure = error; try { tx.abort(); } catch { /* Already aborted. */ } } };
      const apply = (entries, legacy) => {
        try {
          const previous = legacy ?? entries.map(entry => entry.solve);
          const result = transform(previous);
          if (!result || !Array.isArray(result.solves)) throw new Error('Invalid history update.');
          output = result;
          const keys = writeSolveRecords(records, NAMESPACE, entries, result.solves, { compactExisting });
          commitIndex(keys, result.solves);
          if (legacy !== null) history.delete('solves');
        } catch (error) { fail(error); }
      };
      request.onsuccess = () => {
        // The metadata and row change share a transaction. Another tab's
        // change invalidates the snapshot and forces a fresh read.
        if (single && cache && cache.stamp === version.result && Array.isArray(request.result) &&
            cache.keys.length === request.result.length && cache.keys.every((k, i) => request.result[i] === k)) {
          try {
            const keys = request.result;
            output = changeOne(cache.solves, single);
            if (output.unchanged) return;
            const at = output.at;
            if (single.type === 'add') {
              keys.unshift(revision());
              records.add(encodeStoredSolve(single.solve), [NAMESPACE, keys[0]]);
            } else if (single.type === 'remove') {
              records.delete([NAMESPACE, keys.splice(at, 1)[0]]);
            } else {
              records.put(encodeStoredSolve(output.solves[at]), [NAMESPACE, keys[at]]);
            }
            commitIndex(keys, output.solves);
          } catch (error) { fail(error); }
          return;
        }
        if (request.result !== undefined) { readSolveRecords(records, NAMESPACE, request.result, entries => apply(entries, null), fail); return; }
        const remaining = records.count();
        remaining.onsuccess = () => { if (remaining.result) fail(new Error('Missing history index.')); };
        const old = history.get('solves');
        old.onsuccess = () => {
          try {
            let previous = old.result;
            if (previous === undefined) {
              previous = JSON.parse(storage?.getItem('gan_solves') || '[]');
              if (!Array.isArray(previous)) throw new Error('Invalid saved solve history format.');
              previous = previous.filter(item => item && typeof item === 'object');
            }
            if (!Array.isArray(previous)) throw new Error('Invalid history database format.');
            if (!remaining.result) apply([], decodeSolves(previous));
          } catch (error) { fail(error); }
        };
        old.onerror = () => fail(old.error);
      };
      request.onerror = () => fail(request.error);
      tx.oncomplete = () => { if (committed) cache = committed; resolve(output); };
      tx.onabort = () => reject(failure || tx.error || new Error('Could not save solve history.'));
      tx.onerror = () => {};
    });
  }
  return {
    async recover(backup) {
      cache = null;
      return inspectHistory(await open(), null, backup);
    },
    change(single) { return mutate(rows => changeOne(rows, single), { single }); },
    async read() {
      const db = await open();
      const result = await new Promise((resolve, reject) => {
        const tx = db.transaction(['history', 'solve_records'], 'readonly');
        const version = tx.objectStore('history').get(revisionKey);
        const request = tx.objectStore('history').get(INDEX);
        let output, failure;
        const fail = error => { failure = error; try { tx.abort(); } catch { /* Already aborted. */ } };
        request.onsuccess = () => {
          if (request.result === undefined) { output = null; return; }
          readSolveRecords(tx.objectStore('solve_records'), NAMESPACE, request.result, entries => { output = { keys: request.result, stamp: version.result, solves: entries.map(entry => entry.solve), needsCompaction: entries.some(entry => entry.compact) }; }, fail);
        };
        request.onerror = () => fail(request.error);
        tx.oncomplete = () => resolve(output);
        tx.onabort = () => reject(failure || tx.error || new Error('Could not read history.'));
        tx.onerror = () => {};
      });
      if (result === null) return (await mutate(solves => ({ solves }))).solves;
      cache = result;
      if (result.needsCompaction) {
        try { return (await mutate(solves => ({ solves }), { compactExisting: true })).solves; }
        catch { /* The transaction rolled back; the old records remain usable. */ }
      }
      return result.solves;
    },
    mutate,
    async claimAccount(userId) {
      const db = await open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('history', 'readwrite');
        const store = tx.objectStore('history');
        const request = store.get('guest_history_owner');
        let allowed = false;
        request.onsuccess = () => {
          allowed = request.result === undefined || request.result === userId;
          if (request.result === undefined) store.put(userId, 'guest_history_owner');
        };
        tx.oncomplete = () => resolve(allowed);
        tx.onabort = () => reject(tx.error || new Error('Could not claim local history.'));
        tx.onerror = () => {};
      });
    },
  };
}
