import { readCloudChanges, readCloudSnapshot, uploadCloudSolves } from './cloudSolves.js';

// Every operation stays in IndexedDB until the server confirms the upload.
// Tokens prevent an older upload from acknowledging a newer local edit.
export async function syncAccount(store, client, userId, active = () => true) {
  const run = async () => {
    while (active()) {
      const operations = (await store.pending()).slice(0, 100);
      if (!operations.length) break;
      await uploadCloudSolves(client, userId, operations.map(operation => operation.solve));
      if (!active()) return null;
      await store.acknowledgeMany(operations);
    }
    if (!active()) return null;
    let cursor = await store.syncCursor();
    if (cursor === null) {
      const snapshot = await readCloudSnapshot(client, userId);
      if (!active()) return null;
      // Older database installations continue to use the previous full sync
      // until the migration is installed; no local changes are discarded.
      if (snapshot.cursor === null) return store.mergeRemote(snapshot.solves);
      const merged = await store.mergeRemoteChanges(snapshot.solves, snapshot.cursor, null);
      if (!merged) cursor = await store.syncCursor();
      else cursor = snapshot.cursor;
    }
    while (active()) {
      const page = await readCloudChanges(client, cursor);
      if (!active()) return null;
      if (!page.solves.length) return store.existing();
      const merged = await store.mergeRemoteChanges(page.solves, page.cursor, cursor);
      if (merged === null) { cursor = await store.syncCursor(); continue; }
      cursor = page.cursor;
      if (!page.hasMore) return merged;
    }
    return null;
  };
  // Prevent tabs on the same device from uploading an older edit after a newer one.
  if (globalThis.navigator?.locks?.request) return navigator.locks.request(`cube-sync-${userId}`, run);
  return run();
}
