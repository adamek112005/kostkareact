import { useCallback, useEffect, useRef, useState } from 'react';
import { createIndexedSolveStorage } from '../services/indexedSolveStorage.js';
import { createAccountSolveStorage } from '../services/accountSolveStorage.js';
import { readCloudSnapshot } from '../services/cloudSolves.js';
import { syncAccount } from '../services/syncAccount.js';
import { supabase } from '../services/supabaseClient.js';
import { planBackupImport } from '../domain/backup.js';

export function useSolves(auth) {
  const guest = useRef(null), current = useRef(null), channel = useRef(null);
  if (!guest.current) guest.current = createIndexedSolveStorage();
  const [snapshot, setSnapshot] = useState({ solves: [], error: null, loading: true, syncStatus: 'local' });
  const active = context => current.current === context && context.active;

  const prepare = useCallback(context => {
    if (context.preparing) return context.preparing;
    context.preparing = (async () => {
      let solves;
      if (!context.userId) solves = await guest.current.read();
      else {
        solves = await context.store.existing();
        if (solves === null) {
          const remote = await readCloudSnapshot(supabase, context.userId);
          if (!active(context)) throw new Error('Account changed.');
          const canImport = await guest.current.claimAccount(context.userId);
          if (!active(context)) throw new Error('Account changed.');
          const local = canImport ? await guest.current.read() : [];
          solves = await context.store.initialize(remote.solves, local, remote.cursor);
        } else if (await guest.current.claimAccount(context.userId)) {
          if (!active(context)) throw new Error('Account changed.');
          solves = await context.store.importNewGuest(await guest.current.read());
        }
      }
      if (active(context)) setSnapshot({ solves, error: null, loading: false, syncStatus: context.userId ? 'pending' : 'local' });
      return solves;
    })().catch(error => {
      context.preparing = null;
      if (active(context)) setSnapshot(previous => ({ ...previous, loading: false, error: 'Could not load results. Check your connection and try again.', syncStatus: context.userId ? 'error' : 'local' }));
      throw error;
    });
    return context.preparing;
  }, []);

  const startSync = useCallback(context => {
    if (!context?.userId || !active(context)) return Promise.resolve();
    if (context.syncing) { context.needsSync = true; return context.syncing; }
    context.syncing = (async () => {
      await prepare(context);
      do {
        context.needsSync = false;
        if (active(context)) setSnapshot(previous => ({ ...previous, syncStatus: 'syncing' }));
        const solves = await syncAccount(context.store, supabase, context.userId, () => active(context));
        if (solves && active(context)) setSnapshot(previous => ({ ...previous, solves, error: null, syncStatus: 'synced' }));
      } while (active(context) && context.needsSync);
    })().catch(error => {
      if (active(context)) setSnapshot(previous => ({ ...previous, syncStatus: 'error' }));
      throw error;
    }).finally(() => { context.syncing = null; });
    return context.syncing;
  }, [prepare]);

  const reload = useCallback(async () => {
    const context = current.current;
    if (!context) throw new Error('History is loading.');
    await prepare(context);
    if (context.userId) { await startSync(context); return; }
    const solves = await guest.current.read();
    if (active(context)) setSnapshot(previous => ({ ...previous, solves, error: null }));
  }, [prepare, startSync]);

  const mutate = useCallback(async transform => {
    const context = current.current;
    if (!context) throw new Error('History is loading.');
    try {
      await prepare(context);
      if (!active(context)) throw new Error('Account changed. Try again.');
      const result = await context.store.mutate(transform);
      if (active(context)) setSnapshot(previous => ({ ...previous, solves: result.solves, error: null, loading: false, syncStatus: context.userId ? 'pending' : 'local' }));
      try { channel.current?.postMessage({ userId: context.userId }); } catch { /* Local changes are already saved. */ }
      if (context.userId) void startSync(context).catch(() => {});
      return result.value;
    } catch (error) {
      if (active(context)) setSnapshot(previous => ({ ...previous, loading: false, error: 'Could not save solve history. Your previous results were preserved.' }));
      throw error;
    }
  }, [prepare, startSync]);
  const append = useCallback(imported => mutate(existing => ({ solves: [...existing, ...imported] })), [mutate]);
  const importBackup = useCallback((incoming, skipDuplicates) => mutate(existing => {
    const result = planBackupImport(incoming, existing, skipDuplicates);
    return { solves: [...existing, ...result.imported], value: result };
  }), [mutate]);
  const add = useCallback(solve => mutate(existing => ({ solves: [solve, ...existing] })), [mutate]);
  const update = useCallback((id, change) => mutate(existing => ({ solves: existing.map(solve => solve.id === id ? { ...solve, ...change } : solve) })), [mutate]);
  const remove = useCallback(id => mutate(existing => ({ solves: existing.filter(solve => solve.id !== id) })), [mutate]);

  useEffect(() => {
    if (auth.loading) return;
    const userId = auth.user?.id || null;
    const context = { active: true, userId, store: userId ? createAccountSolveStorage(userId) : guest.current, preparing: null, syncing: null, needsSync: false };
    current.current = context;
    setSnapshot({ solves: [], error: null, loading: true, syncStatus: userId ? 'pending' : 'local' });
    void prepare(context).then(() => userId && startSync(context)).catch(() => {});
    const refresh = () => { if (userId) void startSync(context).catch(() => {}); };
    const interval = setInterval(refresh, 30000);
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel.current = new BroadcastChannel('cube_solve_history_v1');
        channel.current.onmessage = event => {
          if (event.data?.userId !== userId) return;
          if (userId) void context.store.existing().then(solves => { if (solves && active(context)) setSnapshot(previous => ({ ...previous, solves })); }).catch(() => {});
          else void guest.current.read().then(solves => { if (active(context)) setSnapshot(previous => ({ ...previous, solves })); }).catch(() => {});
        };
      } catch { /* Cross-tab notifications are optional. */ }
    }
    return () => { context.active = false; clearInterval(interval); window.removeEventListener('online', refresh); window.removeEventListener('focus', refresh); channel.current?.close(); channel.current = null; };
  }, [auth.loading, auth.user?.id, prepare, startSync]);

  return { ...snapshot, reload, append, importBackup, add, update, remove };
}
