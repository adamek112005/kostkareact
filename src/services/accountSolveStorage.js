import { changeOne, inspectHistory } from './historySafety.js';
import { decodeAccountState, encodeAccountState } from './solveCodec.js';
import { readSolveRecords, writeSolveRecords } from './solveRecords.js';

const TOMBSTONE = '__cube_deleted';
const ORDER = '__cube_order';
const CLOCK = '__cube_clock';
const RECORD_KEYS = '__cubert_solve_keys_v2';
const token = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
const keyOf = solve => String(solve.id);
const visible = solve => solve && !solve[TOMBSTONE];
const sorted = solves => [...solves].sort((a, b) => (Number(b[ORDER]) || 0) - (Number(a[ORDER]) || 0) || keyOf(b).localeCompare(keyOf(a)));
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().filter(key => value[key] !== undefined).map(key => [key, canonical(value[key])]));
  return value;
}
const serialized = value => JSON.stringify(canonical(value));
const sameAttempt = (a, b) => serialized([Number(a.ms ?? Number(a.time) * 1000), a.scramble || '', a.moves || [], Boolean(a.manual)]) === serialized([Number(b.ms ?? Number(b.time) * 1000), b.scramble || '', b.moves || [], Boolean(b.manual)]);
function readClock(value) {
  const result = Object.create(null);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  for (const [device, count] of Object.entries(value)) if (device && Number.isSafeInteger(count) && count > 0) result[device] = count;
  return result;
}
function nextClock(value, deviceId) {
  const clock = readClock(value);
  clock[deviceId] = (clock[deviceId] || 0) + 1;
  return clock;
}
function compareClocks(left, right) {
  const a = readClock(left), b = readClock(right);
  let greater = false, smaller = false;
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    greater ||= (a[key] || 0) > (b[key] || 0);
    smaller ||= (a[key] || 0) < (b[key] || 0);
  }
  return greater && smaller ? 'concurrent' : greater ? 'newer' : smaller ? 'older' : 'equal';
}
function sameContent(left, right) {
  const clean = solve => Object.fromEntries(Object.entries(solve || {}).filter(([key]) => key !== CLOCK && key !== ORDER));
  return serialized(clean(left)) === serialized(clean(right));
}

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
  let opening, cache;
  const open = () => opening ||= new Promise((resolve, reject) => {
    if (!indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
    // Prevent an older app from opening records in the binary format.
    const request = indexedDB.open(name, 3);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('accounts')) db.createObjectStore('accounts');
      if (!db.objectStoreNames.contains('solve_records')) db.createObjectStore('solve_records');
    };
    request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); opening = null; }; resolve(db); };
    request.onerror = () => reject(request.error || new Error('Could not open account history.'));
    request.onblocked = () => reject(new Error('Account history is blocked by another tab.'));
  }).catch(error => { opening = null; throw error; });
  async function transaction(fn, { compactExisting = false, single = false } = {}) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['accounts', 'solve_records'], 'readwrite');
      const store = tx.objectStore('accounts');
      const records = tx.objectStore('solve_records');
      const request = store.get(userId);
      let output, failure, committed;
      const fail = error => { if (!failure) { failure = error; try { tx.abort(); } catch { /* Already aborted. */ } } };
      request.onsuccess = () => {
        const raw = request.result;
        const apply = entries => {
          try {
            const state = raw && Object.hasOwn(raw, RECORD_KEYS) ? decodeAccountState({ ...raw, solves: entries.map(entry => entry.solve) }) : decodeAccountState(raw);
            if (state && Object.hasOwn(state, RECORD_KEYS)) delete state[RECORD_KEYS];
            const result = fn(state);
            if (!result || !result.state || !Array.isArray(result.state.solves)) throw new Error('Invalid account history update.');
            output = result.value;
            const keys = writeSolveRecords(records, String(userId), entries, result.state.solves, { compactExisting });
            const encoded = encodeAccountState(result.state, { includeSolves: false });
            delete encoded.solves;
            encoded[RECORD_KEYS] = keys;
            encoded.revision = token();
            committed = { revision: encoded.revision, entries: result.state.solves.map((solve, index) => ({ solve, key: keys[index] })) };
            store.put(encoded, userId);
          } catch (error) { fail(error); }
        };
        if (single && cache && raw?.revision === cache.revision && Array.isArray(raw?.[RECORD_KEYS]) &&
            raw[RECORD_KEYS].length === cache.entries.length && cache.entries.every((e, i) => e.key === raw[RECORD_KEYS][i])) apply(cache.entries);
        else if (raw && Object.hasOwn(raw, RECORD_KEYS)) readSolveRecords(records, String(userId), raw[RECORD_KEYS], apply, fail);
        else apply([]);
      };
      request.onerror = () => fail(request.error);
      tx.oncomplete = () => { if (committed) cache = committed; resolve(output); };
      tx.onabort = () => reject(failure || tx.error || new Error('Could not save account history.'));
      tx.onerror = () => {};
    });
  }
  const requireState = state => { if (!state?.initialized) throw new Error('Account history is not ready.'); return state; };
  return {
    async recover(backup) {
      cache = null;
      return inspectHistory(await open(), userId, backup);
    },
    change(single) { return this.mutate(rows => changeOne(rows, single), { single: true }); },
    async existing() {
      const db = await open();
      const result = await new Promise((resolve, reject) => {
        const tx = db.transaction(['accounts', 'solve_records'], 'readonly'); const request = tx.objectStore('accounts').get(userId);
        let output, failure;
        const fail = error => { failure = error; try { tx.abort(); } catch { /* Already aborted. */ } };
        request.onsuccess = () => {
          const raw = request.result;
          if (!raw?.initialized) { output = { solves: null }; return; }
          if (!Object.hasOwn(raw, RECORD_KEYS)) { output = { legacy: true }; return; }
          readSolveRecords(tx.objectStore('solve_records'), String(userId), raw[RECORD_KEYS], entries => { output = { revision: raw.revision, entries, solves: entries.map(entry => entry.solve), needsCompaction: entries.some(entry => entry.compact) }; }, fail);
        };
        request.onerror = () => fail(request.error);
        tx.oncomplete = () => resolve(output);
        tx.onabort = () => reject(failure || tx.error || new Error('Could not read account history.'));
        tx.onerror = () => {};
      });
      if (result.legacy) return transaction(current => { const latest = requireState(current); return { state: latest, value: latest.solves }; });
      if (result.needsCompaction) {
        try { return await transaction(current => { const latest = requireState(current); return { state: latest, value: latest.solves }; }, { compactExisting: true }); }
        catch { /* The transaction rolled back; the old records remain usable. */ }
      }
      if (result.entries) cache = result;
      return result.solves;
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
    deviceId() {
      return transaction(current => {
        const state = requireState(current);
        const deviceId = state.deviceId || token();
        return { state: { ...state, deviceId }, value: deviceId };
      });
    },
    async transferWarnings() {
      const db = await open();
      return new Promise((resolve, reject) => {
        const request = db.transaction('accounts', 'readonly').objectStore('accounts').get(userId);
        request.onsuccess = () => { try { resolve(requireState(request.result).transferWarnings || []); } catch (error) { reject(error); } };
        request.onerror = () => reject(request.error);
      });
    },
    clearTransferWarnings() {
      return transaction(current => { const state = requireState(current); return { state: { ...state, transferWarnings: [] }, value: undefined }; });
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
    mutate(transform, options) {
      return transaction(current => {
        const state = requireState(current);
        const result = transform(state.solves);
        if (!result || !Array.isArray(result.solves)) throw new Error('Invalid history update.');
        const deviceId = state.deviceId || token();
        const old = new Map(state.solves.map(solve => [keyOf(solve), solve]));
        const existingOrders = state.solves.map(solve => Number(solve[ORDER])).filter(Number.isFinite);
        let top = existingOrders.reduce((max, value) => Math.max(max, value), Date.now());
        let bottom = existingOrders.reduce((min, value) => Math.min(min, value), Date.now());
        const knownIndex = result.solves.findIndex(solve => old.has(keyOf(solve)));
        const next = result.solves.map((solve, index) => {
          const previous = old.get(keyOf(solve));
          if (previous) return solve === previous ? previous : { ...solve, [ORDER]: previous[ORDER] };
          return { ...solve, [ORDER]: knownIndex < 0 || index < knownIndex ? ++top : --bottom };
        });
        // New entries at the front are assigned in reverse to preserve list order.
        const frontCount = knownIndex < 0 ? next.length : knownIndex;
        for (let i = 0; i < frontCount; i++) if (!old.has(keyOf(next[i]))) next[i][ORDER] = top - i;
        const pending = Object.assign(Object.create(null), state.pending);
        const deletedIds = new Set(state.deletedIds || []);
        const deletedClocks = { ...(state.deletedClocks || {}) };
        const deletedAtCursor = { ...(state.deletedAtCursor || {}) };
        for (const solve of next) {
          const previous = old.get(keyOf(solve));
          if (previous !== solve && JSON.stringify(previous) !== JSON.stringify(solve)) {
            solve[CLOCK] = nextClock(previous?.[CLOCK] || deletedClocks[keyOf(solve)], deviceId);
            pending[keyOf(solve)] = { token: token(), solve };
          }
        }
        for (const solve of next) deletedIds.delete(keyOf(solve));
        for (const solve of next) { delete deletedClocks[keyOf(solve)]; delete deletedAtCursor[keyOf(solve)]; }
        const ids = new Set(next.map(keyOf));
        for (const solve of state.solves) if (!ids.has(keyOf(solve))) { const clock = nextClock(solve[CLOCK], deviceId); pending[keyOf(solve)] = { token: token(), solve: { id: solve.id, [TOMBSTONE]: true, [CLOCK]: clock } }; deletedIds.add(keyOf(solve)); deletedClocks[keyOf(solve)] = clock; deletedAtCursor[keyOf(solve)] = state.syncCursor ?? null; }
        return { state: { ...state, deviceId, solves: next, pending, deletedIds: [...deletedIds], deletedClocks, deletedAtCursor }, value: { ...result, solves: next } };
      }, options);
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
    mergeLegacyForTransfer(remote, revisions = {}) {
      return transaction(current => {
        const state = requireState(current), all = new Map(state.solves.map(solve => [keyOf(solve), solve]));
        const deleted = new Set([...(state.remoteDeleted || []), ...(state.deletedIds || [])]);
        const warnings = [...(state.transferWarnings || [])];
        const copies = new Map();
        for (const solve of state.solves) if (solve.__cube_legacy_source) {
          const source = String(solve.__cube_legacy_source);
          if (!copies.has(source)) copies.set(source, []);
          copies.get(source).push(solve);
        }
        function saveConflict(id, solve) {
          const alreadySaved = (copies.get(id) || []).some(copy => {
            const restored = { ...copy, id: solve.id };
            delete restored.__cube_legacy_source;
            delete restored.__cube_conflict_source;
            return sameContent(restored, solve);
          });
          if (!alreadySaved) {
            const copyId = `legacy-conflict:${id}:${token()}`;
            const copy = { ...solve, id: copyId, __cube_conflict_source: id, __cube_legacy_source: id };
            all.set(copyId, copy);
            if (!copies.has(id)) copies.set(id, []);
            copies.get(id).push(copy);
            warnings.push({ id, copyId, reason: 'edit' });
          }
        }
        for (const solve of remote) {
          const id = keyOf(solve), existing = all.get(id);
          if (!visible(solve)) {
            if (state.pending[id] && visible(state.pending[id].solve)) {
              if (!warnings.some(warning => warning.id === id && warning.reason === 'deletion')) warnings.push({ id, reason: 'deletion' });
            } else { all.delete(id); deleted.add(id); }
            continue;
          }
          if (deleted.has(id)) {
            const at = state.deletedAtCursor?.[id], revision = revisions[id];
            const definitelyOld = typeof at === 'string' && /^(0|[1-9]\d*)$/.test(at) && typeof revision === 'string' && /^(0|[1-9]\d*)$/.test(revision) && BigInt(revision) <= BigInt(at);
            if (!definitelyOld) saveConflict(id, solve);
            continue;
          }
          if (!existing) { all.set(id, solve); continue; }
          if (sameContent(existing, solve)) continue;
          const relation = compareClocks(solve[CLOCK], existing[CLOCK]);
          if (!state.pending[id] && relation === 'newer') { all.set(id, solve); continue; }
          if (!state.pending[id] && relation === 'older' && Object.keys(readClock(solve[CLOCK])).length) continue;
          saveConflict(id, solve);
        }
        const solves = sorted([...all.values()]);
        return { state: { ...state, solves, deletedIds: [...deleted], transferWarnings: warnings }, value: solves };
      });
    },
    reconcileLegacyDeletions(remote, nextCursor, expectedCursor) {
      if (typeof nextCursor !== 'string' || !/^(0|[1-9]\d*)$/.test(nextCursor)) throw new Error('Invalid synchronization cursor.');
      return transaction(current => {
        const state = requireState(current);
        if ((state.syncCursor ?? null) !== expectedCursor) return { state, value: null };
        const all = new Map(state.solves.map(solve => [keyOf(solve), solve]));
        const deleted = new Set([...(state.remoteDeleted || []), ...(state.deletedIds || [])]);
        const remoteDeleted = new Set(state.remoteDeleted || []);
        const warnings = [...(state.transferWarnings || [])];
        for (const solve of remote) {
          const id = keyOf(solve), existing = all.get(id);
          if (visible(solve)) {
            remoteDeleted.delete(id);
            if (!Object.hasOwn(state.deletedAtCursor || {}, id) && !(state.pending[id] && !visible(state.pending[id].solve))) deleted.delete(id);
            continue;
          }
          if (existing && (state.pending[id] || Object.keys(readClock(existing[CLOCK])).length)) {
            if (!warnings.some(warning => warning.id === id && warning.reason === 'deletion')) warnings.push({ id, reason: 'deletion' });
            continue;
          }
          all.delete(id); deleted.add(id); remoteDeleted.add(id);
        }
        const solves = sorted([...all.values()]);
        return { state: { ...state, solves, deletedIds: [...deleted], remoteDeleted: [...remoteDeleted], syncCursor: nextCursor, transferWarnings: warnings }, value: solves };
      });
    },
    transferSnapshot() {
      return transaction(current => {
        const state = requireState(current);
        const deleted = new Set([...(state.remoteDeleted || []), ...(state.deletedIds || [])]);
        for (const operation of Object.values(state.pending)) if (!visible(operation.solve)) deleted.add(keyOf(operation.solve));
        for (const solve of state.solves) deleted.delete(keyOf(solve));
        return { state, value: { solves: state.solves, deleted: [...deleted].map(id => ({ id, clock: readClock(state.deletedClocks?.[id] || state.pending[id]?.solve?.[CLOCK]), cloudCursor: state.deletedAtCursor?.[id] ?? null })), operations: Object.values(state.pending) } };
      });
    },
    receiveTransfer(transferId, incoming, deletedIds) {
      if (typeof transferId !== 'string' || !transferId || !Array.isArray(incoming) || !Array.isArray(deletedIds)) throw new Error('Invalid transfer.');
      for (const solve of incoming) if (!solve || typeof solve !== 'object' || Array.isArray(solve) || (typeof solve.id !== 'string' && typeof solve.id !== 'number') || String(solve.id).trim() === '' || !visible(solve)) throw new Error('Invalid result in transfer.');
      for (const entry of deletedIds) { const id = typeof entry === 'object' && entry !== null ? entry.id : entry; if ((typeof id !== 'string' && typeof id !== 'number') || String(id).trim() === '') throw new Error('Invalid deletion in transfer.'); }
      return transaction(current => {
        const state = requireState(current), processed = new Set(state.receivedTransfers || []);
        if (processed.has(transferId)) return { state, value: { solves: state.solves, conflicts: 0, alreadyProcessed: true } };
        const all = new Map(state.solves.map(solve => [keyOf(solve), solve]));
        const deleted = new Set([...(state.remoteDeleted || []), ...(state.deletedIds || [])]);
        const deletedClocks = { ...(state.deletedClocks || {}) };
        const deletedAtCursor = { ...(state.deletedAtCursor || {}) };
        const pending = { ...state.pending };
        const warnings = [...(state.transferWarnings || [])];
        let conflicts = 0;
        for (const solve of incoming) {
          const id = keyOf(solve), existing = all.get(id), wasDeleted = deleted.has(id);
          const relation = compareClocks(solve[CLOCK], existing?.[CLOCK] || deletedClocks[id]);
          const collision = existing && !sameAttempt(existing, solve);
          const conflict = collision || ((existing || wasDeleted) && (relation === 'concurrent' || (relation === 'equal' && (wasDeleted || !sameContent(existing, solve)))));
          if (conflict) {
            const copyId = `conflict:${transferId}:${id}`;
            all.set(copyId, { ...solve, id: copyId, __cube_conflict_source: id });
            warnings.push({ id, copyId, reason: 'edit' });
            conflicts++;
          } else if ((!existing && !wasDeleted) || relation === 'newer') {
            all.set(id, solve); deleted.delete(id); delete deletedClocks[id]; delete deletedAtCursor[id]; delete pending[id];
          }
        }
        for (const entry of deletedIds) {
          const id = String(typeof entry === 'object' && entry !== null ? entry.id : entry);
          const remoteClock = typeof entry === 'object' && entry !== null ? entry.clock : null;
          const existing = all.get(id);
          const relation = compareClocks(remoteClock, existing?.[CLOCK] || deletedClocks[id]);
          if (existing && (relation === 'equal' || relation === 'concurrent')) { warnings.push({ id, reason: 'deletion' }); conflicts++; continue; }
          if (relation === 'older') continue;
          all.delete(id); deleted.add(id); deletedClocks[id] = readClock(remoteClock); deletedAtCursor[id] = typeof entry === 'object' && entry !== null && typeof entry.cloudCursor === 'string' && /^(0|[1-9]\d*)$/.test(entry.cloudCursor) ? entry.cloudCursor : null; delete pending[id];
        }
        processed.add(transferId);
        const solves = sorted([...all.values()]);
        return { state: { ...state, solves, pending, deletedIds: [...deleted], deletedClocks, deletedAtCursor, remoteDeleted: [...deleted], receivedTransfers: [...processed], transferWarnings: warnings }, value: { solves, conflicts, alreadyProcessed: false } };
      });
    },
  };
}
