import { readCloudSolves, uploadCloudSolves } from './cloudSolves.js';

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
    const remote = await readCloudSolves(client, userId);
    if (!active()) return null;
    return store.mergeRemote(remote);
  };
  // Prevent tabs on the same device from uploading an older edit after a newer one.
  if (globalThis.navigator?.locks?.request) return navigator.locks.request(`cube-sync-${userId}`, run);
  return run();
}
