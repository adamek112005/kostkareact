const TOMBSTONE = '__cube_deleted';
const ORDER = '__cube_order';
const token = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
const keyOf = solve => String(solve.id);
const visible = solve => solve && !solve[TOMBSTONE];
const sorted = solves => [...solves].sort((a, b) => (Number(b[ORDER]) || 0) - (Number(a[ORDER]) || 0) || keyOf(b).localeCompare(keyOf(a)));
const sameAttempt = (a, b) => JSON.stringify([Number(a.ms ?? Number(a.time) * 1000), a.scramble || '', a.moves || [], Boolean(a.manual)]) === JSON.stringify([Number(b.ms ?? Number(b.time) * 1000), b.scramble || '', b.moves || [], Boolean(b.manual)]);

// Match only the same ID and underlying attempt; two identical times and
// scrambles with distinct IDs may be separate solves and must both survive.
function prepareGuestImports(guest, existing, deletedIds) {
  const ids = new Map(existing.map(solve => [keyOf(solve), solve]));
  const existingIds = new Set(ids.keys()), matched = new Set();
  const imported = [];
  for (const solve of guest) {
    if (deletedIds.has(keyOf(solve))) continue;
    let id = solve?.id;
    const old = ids.get(String(id));
    if (old && existingIds.has(String(id)) && !matched.has(String(id)) && sameAttempt(old, solve)) { matched.add(String(id)); continue; }
    if ((typeof id !== 'string' && typeof id !== 'number') || String(id).trim() === '' || ids.has(String(id))) {
      do { id = token(); } while (ids.has(String(id)) || deletedIds.has(String(id)));
    }
    const next = { ...solve, id };
    ids.set(String(id), next);
    imported.push(next);
  }
  return imported;
}

// Account data and its outbox are committed in the same IndexedDB transaction.
// A separate bucket for each account prevents cross-account data disclosure.
export function createAccountSolveStorage(userId, { indexedDB = globalThis.indexedDB, name = 'cube_account_history_v1' } = {}) {
  if (!userId) throw new Error('An account is required.');
  let opening;
  const open = () => opening ||= new Promise((resolve, reject) => {
    if (!indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('accounts');
    request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); opening = null; }; resolve(db); };
    request.onerror = () => reject(request.error || new Error('Could not open account history.'));
    request.onblocked = () => reject(new Error('Account history is blocked by another tab.'));
  }).catch(error => { opening = null; throw error; });
  async function transaction(fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('accounts', 'readwrite');
      const store = tx.objectStore('accounts');
      const request = store.get(userId);
      let output, failure;
      request.onsuccess = () => {
        try {
          const result = fn(request.result);
          if (!result || !result.state) throw new Error('Invalid account history update.');
          output = result.value;
          store.put(result.state, userId);
        } catch (error) { failure = error; tx.abort(); }
      };
      tx.oncomplete = () => resolve(output);
      tx.onabort = () => reject(failure || tx.error || new Error('Could not save account history.'));
      tx.onerror = () => {};
    });
  }
  const requireState = state => { if (!state?.initialized) throw new Error('Account history is not ready.'); return state; };
  return {
    async existing() {
      const db = await open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('accounts', 'readonly'); const request = tx.objectStore('accounts').get(userId);
        request.onsuccess = () => resolve(request.result?.initialized ? request.result.solves : null);
        request.onerror = () => reject(request.error);
      });
    },
    initialize(remote, guest, syncCursor = null) {
      return transaction(state => {
        if (state?.initialized) return { state, value: state.solves };
        const server = sorted(remote.filter(visible));
        // A server-side deletion must not be re-imported from an older device.
        // Keep the guest copy untouched, including any colliding IDs.
        const deletedIds = new Set(remote.filter(solve => !visible(solve)).map(keyOf));
        const imported = prepareGuestImports(guest, server, deletedIds);
        let nextOrder = server.reduce((min, solve) => Math.min(min, Number(solve[ORDER]) || Date.now()), Date.now()) - 1;
        const importedWithOrder = imported.map(solve => ({ ...solve, [ORDER]: nextOrder-- }));
        const pending = Object.fromEntries(importedWithOrder.map(solve => [keyOf(solve), { token: token(), solve }]));
        const solves = [...server, ...importedWithOrder];
        return { state: { initialized: true, solves, pending, guestSeen: guest.map(keyOf), remoteDeleted: [...deletedIds], syncCursor }, value: solves };
      });
    },
    async syncCursor() {
      const db = await open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('accounts', 'readonly');
        const request = tx.objectStore('accounts').get(userId);
        request.onsuccess = () => { try { resolve(requireState(request.result).syncCursor ?? null); } catch (error) { reject(error); } };
        request.onerror = () => reject(request.error);
      });
    },
    importNewGuest(guest) {
      return transaction(current => {
        const state = requireState(current);
        const seen = new Set(state.guestSeen || []), deleted = new Set(state.remoteDeleted || []);
        const candidates = guest.filter(solve => !seen.has(keyOf(solve)) && !deleted.has(keyOf(solve)));
        const imported = prepareGuestImports(candidates, state.solves, deleted);
        const top = state.solves.reduce((max, solve) => Math.max(max, Number(solve[ORDER]) || 0), Date.now());
        const additions = imported.map((solve, index) => ({ ...solve, [ORDER]: top + imported.length - index }));
        const pending = Object.assign(Object.create(null), state.pending);
        for (const solve of additions) pending[keyOf(solve)] = { token: token(), solve };
        const solves = [...additions, ...state.solves];
        return { state: { ...state, solves, pending, guestSeen: [...new Set([...seen, ...guest.map(keyOf)])] }, value: solves };
      });
    },
    mutate(transform) {
      return transaction(current => {
        const state = requireState(current);
        const result = transform(state.solves);
        if (!result || !Array.isArray(result.solves)) throw new Error('Invalid history update.');
        const old = new Map(state.solves.map(solve => [keyOf(solve), solve]));
        const existingOrders = state.solves.map(solve => Number(solve[ORDER])).filter(Number.isFinite);
        let top = existingOrders.reduce((max, value) => Math.max(max, value), Date.now());
        let bottom = existingOrders.reduce((min, value) => Math.min(min, value), Date.now());
        const knownIndex = result.solves.findIndex(solve => old.has(keyOf(solve)));
        const next = result.solves.map((solve, index) => {
          const previous = old.get(keyOf(solve));
          if (previous) return { ...solve, [ORDER]: previous[ORDER] };
          return { ...solve, [ORDER]: knownIndex < 0 || index < knownIndex ? ++top : --bottom };
        });
        // New entries at the front are assigned in reverse to preserve list order.
        const frontCount = knownIndex < 0 ? next.length : knownIndex;
        for (let i = 0; i < frontCount; i++) if (!old.has(keyOf(next[i]))) next[i][ORDER] = top - i;
        const pending = Object.assign(Object.create(null), state.pending);
        for (const solve of next) if (JSON.stringify(old.get(keyOf(solve))) !== JSON.stringify(solve)) pending[keyOf(solve)] = { token: token(), solve };
        const ids = new Set(next.map(keyOf));
        for (const solve of state.solves) if (!ids.has(keyOf(solve))) pending[keyOf(solve)] = { token: token(), solve: { id: solve.id, [TOMBSTONE]: true } };
        return { state: { ...state, solves: next, pending }, value: { ...result, solves: next } };
      });
    },
    pending() { return transaction(state => ({ state: requireState(state), value: Object.values(state.pending) })); },
    acknowledge(solve, operationToken) {
      return transaction(current => {
        const state = requireState(current), pending = { ...state.pending }, id = keyOf(solve);
        if (pending[id]?.token === operationToken) delete pending[id];
        return { state: { ...state, pending }, value: Object.keys(pending).length };
      });
    },
    acknowledgeMany(operations) {
      return transaction(current => {
        const state = requireState(current), pending = { ...state.pending };
        for (const operation of operations) {
          const id = keyOf(operation.solve);
          if (pending[id]?.token === operation.token) delete pending[id];
        }
        return { state: { ...state, pending }, value: Object.keys(pending).length };
      });
    },
    mergeRemote(remote) {
      return transaction(current => {
        const state = requireState(current), all = new Map(remote.map(solve => [keyOf(solve), solve]));
        for (const operation of Object.values(state.pending)) all.set(keyOf(operation.solve), operation.solve);
        const solves = sorted([...all.values()].filter(visible));
        return { state: { ...state, solves, remoteDeleted: [...all.values()].filter(solve => !visible(solve)).map(keyOf) }, value: solves };
      });
    },
    mergeRemoteChanges(remote, nextCursor, expectedCursor) {
      if (typeof nextCursor !== 'string' || !/^(0|[1-9]\d*)$/.test(nextCursor)) throw new Error('Invalid synchronization cursor.');
      return transaction(current => {
        const state = requireState(current);
        if ((state.syncCursor ?? null) !== expectedCursor) return { state, value: null };
        const all = new Map(state.solves.map(solve => [keyOf(solve), solve]));
        const deleted = new Set(state.remoteDeleted || []);
        for (const solve of remote) {
          const id = keyOf(solve);
          if (visible(solve)) { all.set(id, solve); deleted.delete(id); }
          else { all.delete(id); deleted.add(id); }
        }
        // Unsynchronized edits always win locally until their upload is acknowledged.
        for (const operation of Object.values(state.pending)) {
          const id = keyOf(operation.solve);
          if (visible(operation.solve)) all.set(id, operation.solve);
          else all.delete(id);
        }
        const solves = sorted([...all.values()]);
        return { state: { ...state, solves, remoteDeleted: [...deleted], syncCursor: nextCursor }, value: solves };
      });
    },
  };
}
