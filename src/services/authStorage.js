// Keep the auth session out of localStorage, which may already be full of the
// user's legacy solve history. Supabase supports asynchronous storage adapters.
export function createAuthStorage(indexedDB = globalThis.indexedDB) {
  let opening;
  function open() {
    if (!opening) opening = new Promise((resolve, reject) => {
      if (!indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
      const request = indexedDB.open('cube_auth_v1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('session');
      request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); opening = null; }; resolve(db); };
      request.onerror = () => reject(request.error || new Error('Could not open account storage.'));
      request.onblocked = () => reject(new Error('Account storage is blocked by another tab.'));
    }).catch(error => { opening = null; throw error; });
    return opening;
  }
  async function run(mode, operation) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('session', mode), request = operation(tx.objectStore('session'));
      let value;
      request.onsuccess = () => { value = request.result; };
      tx.oncomplete = () => resolve(value ?? null);
      tx.onabort = () => reject(tx.error || new Error('Could not save account session.'));
      tx.onerror = () => {};
    });
  }
  return {
    getItem: key => run('readonly', store => store.get(key)),
    setItem: (key, value) => run('readwrite', store => store.put(value, key)),
    removeItem: key => run('readwrite', store => store.delete(key)),
  };
}
