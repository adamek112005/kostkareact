import { decodeSolves, encodeSolve, encodeSolves } from './solveCodec.js';

// Transactions serialize writes across tabs. The legacy localStorage copy is
// intentionally retained: migration must never remove the user's only backup.
export function createIndexedSolveStorage({ indexedDB = globalThis.indexedDB, storage = globalThis.localStorage, name = 'cube_solve_history_v1' } = {}) {
  let opening;
  function open() {
    if (!opening) opening = new Promise((resolve, reject) => {
      if (!indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('history');
      request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); opening = null; }; resolve(db); };
      request.onerror = () => reject(request.error || new Error('Could not open history database.'));
      request.onblocked = () => reject(new Error('History database is blocked by another tab.'));
    }).catch(error => { opening = null; throw error; });
    return opening;
  }
  async function mutate(transform) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('history', 'readwrite');
      const store = tx.objectStore('history');
      const get = store.get('solves');
      let output, failure;
      get.onsuccess = () => {
        try {
          let previous = get.result;
          if (previous === undefined) {
            previous = JSON.parse(storage?.getItem('gan_solves') || '[]');
            if (!Array.isArray(previous)) throw new Error('Invalid saved solve history format.');
            previous = previous.filter(item => item && typeof item === 'object');
          }
          if (!Array.isArray(previous)) throw new Error('Invalid history database format.');
          previous = decodeSolves(previous);
          const result = transform(previous);
          if (!result || !Array.isArray(result.solves)) throw new Error('Invalid history update.');
          output = result;
          store.put(encodeSolves(result.solves), 'solves');
        } catch (error) { failure = error; tx.abort(); }
      };
      tx.oncomplete = () => resolve(output);
      tx.onabort = () => reject(failure || tx.error || new Error('Could not save solve history.'));
      tx.onerror = () => {};
    });
  }
  return {
    async read() {
      const db = await open();
      const raw = await new Promise((resolve, reject) => {
        const tx = db.transaction('history', 'readonly');
        const request = tx.objectStore('history').get('solves');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('Could not read history.'));
      });
      if (raw === undefined) return (await mutate(solves => ({ solves }))).solves;
      if (!Array.isArray(raw)) throw new Error('Invalid history database format.');
      if (raw.some(solve => encodeSolve(solve) !== solve)) return (await mutate(solves => ({ solves }))).solves;
      return decodeSolves(raw);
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
