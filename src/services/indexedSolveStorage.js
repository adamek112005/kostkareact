import { decodeSolves } from './solveCodec.js';
import { readSolveRecords, writeSolveRecords } from './solveRecords.js';

const INDEX = 'solve_record_keys_v2';
const NAMESPACE = 'guest';

// Old array and new records are swapped in a single transaction. If a write
// fails, IndexedDB rolls the entire migration back; localStorage is untouched.
export function createIndexedSolveStorage({ indexedDB = globalThis.indexedDB, storage = globalThis.localStorage, name = 'cube_solve_history_v1' } = {}) {
  let opening;
  function open() {
    if (!opening) opening = new Promise((resolve, reject) => {
      if (!indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
      const request = indexedDB.open(name, 2);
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
  async function mutate(transform) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['history', 'solve_records'], 'readwrite');
      const history = tx.objectStore('history'), records = tx.objectStore('solve_records');
      const request = history.get(INDEX);
      let output, failure;
      const fail = error => { if (!failure) { failure = error; try { tx.abort(); } catch { /* Already aborted. */ } } };
      const apply = (entries, legacy) => {
        try {
          const previous = legacy ?? entries.map(entry => entry.solve);
          const result = transform(previous);
          if (!result || !Array.isArray(result.solves)) throw new Error('Invalid history update.');
          output = result;
          const keys = writeSolveRecords(records, NAMESPACE, entries, result.solves);
          history.put(keys, INDEX);
          if (legacy !== null) history.delete('solves');
        } catch (error) { fail(error); }
      };
      request.onsuccess = () => {
        if (request.result !== undefined) { readSolveRecords(records, NAMESPACE, request.result, entries => apply(entries, null), fail); return; }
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
            apply([], decodeSolves(previous));
          } catch (error) { fail(error); }
        };
        old.onerror = () => fail(old.error);
      };
      request.onerror = () => fail(request.error);
      tx.oncomplete = () => resolve(output);
      tx.onabort = () => reject(failure || tx.error || new Error('Could not save solve history.'));
      tx.onerror = () => {};
    });
  }
  return {
    async read() {
      const db = await open();
      const result = await new Promise((resolve, reject) => {
        const tx = db.transaction(['history', 'solve_records'], 'readonly');
        const request = tx.objectStore('history').get(INDEX);
        let output, failure;
        const fail = error => { failure = error; try { tx.abort(); } catch { /* Already aborted. */ } };
        request.onsuccess = () => {
          if (request.result === undefined) { output = null; return; }
          readSolveRecords(tx.objectStore('solve_records'), NAMESPACE, request.result, entries => { output = entries.map(entry => entry.solve); }, fail);
        };
        request.onerror = () => fail(request.error);
        tx.oncomplete = () => resolve(output);
        tx.onabort = () => reject(failure || tx.error || new Error('Could not read history.'));
        tx.onerror = () => {};
      });
      return result === null ? (await mutate(solves => ({ solves }))).solves : result;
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
