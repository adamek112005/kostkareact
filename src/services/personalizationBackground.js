const MAX_BACKGROUND_BYTES = 8 * 1024 * 1024;
const SUPPORTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export function validateBackgroundImage(file) {
  if (!file || !SUPPORTED_IMAGE_TYPES.has(file.type)) throw new Error('Choose a JPG, PNG, WebP or GIF image.');
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_BACKGROUND_BYTES) throw new Error('Choose an image smaller than 8 MB.');
  return file;
}

// Images stay in the browser, separately for each account or the guest profile.
export function createPersonalizationBackgroundStore({ indexedDB = globalThis.indexedDB, name = 'cube_personalization_background_v1' } = {}) {
  let opening;
  function open() {
    if (!opening) opening = new Promise((resolve, reject) => {
      if (!indexedDB) { reject(new Error('Image storage is unavailable.')); return; }
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('backgrounds');
      request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); opening = null; }; resolve(db); };
      request.onerror = () => reject(request.error || new Error('Could not open image storage.'));
      request.onblocked = () => reject(new Error('Image storage is blocked by another tab.'));
    }).catch(error => { opening = null; throw error; });
    return opening;
  }
  async function transact(owner, file, write) {
    if (typeof owner !== 'string' || !owner) throw new Error('Invalid profile.');
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('backgrounds', write ? 'readwrite' : 'readonly');
      const store = tx.objectStore('backgrounds');
      const request = !write ? store.get(owner) : file ? store.put(validateBackgroundImage(file), owner) : store.delete(owner);
      let value = null;
      request.onsuccess = () => { if (!write) value = request.result || null; };
      tx.oncomplete = () => resolve(value);
      tx.onabort = tx.onerror = () => reject(tx.error || new Error('Could not access image storage.'));
    });
  }
  return { read: owner => transact(owner, null, false), write: (owner, file) => transact(owner, file, true) };
}
