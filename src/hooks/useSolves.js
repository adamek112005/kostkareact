import { useCallback, useEffect, useRef, useState } from 'react';
import { createIndexedSolveStorage } from '../services/indexedSolveStorage.js';
import { createAccountSolveStorage } from '../services/accountSolveStorage.js';
import { cancelOutgoingTransfer, listOutgoingTransfers, listTransferDevices, receiveDeviceTransfers, registerTransferDevice, sendDeviceTransfer } from '../services/deviceTransfers.js';
import { supabase } from '../services/supabaseClient.js';
import { planBackupImport } from '../domain/backup.js';

export function useSolves(auth) {
  const guest = useRef(null), current = useRef(null), channel = useRef(null);
  if (!guest.current) guest.current = createIndexedSolveStorage();
  const [snapshot, setSnapshot] = useState({ solves: [], error: null, loading: true, syncStatus: 'local' });
  const [devices, setDevices] = useState([]);
  const [outgoingTransfers, setOutgoingTransfers] = useState([]);
  const [transferMessage, setTransferMessage] = useState('');
  const [transferWarnings, setTransferWarnings] = useState([]);
  const active = context => current.current === context && context.active;

  const prepare = useCallback(context => {
    if (context.preparing) return context.preparing;
    context.preparing = (async () => {
      let solves;
      if (!context.userId) solves = await guest.current.read();
      else {
        solves = await context.store.existing();
        if (solves === null) {
          const canImport = await guest.current.claimAccount(context.userId);
          if (!active(context)) throw new Error('Account changed.');
          const local = canImport ? await guest.current.read() : [];
          solves = await context.store.initialize([], local);
        } else if (await guest.current.claimAccount(context.userId)) {
          if (!active(context)) throw new Error('Account changed.');
          solves = await context.store.importNewGuest(await guest.current.read());
        }
      }
      if (active(context)) setSnapshot({ solves, error: null, loading: false, syncStatus: 'local' });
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
        const deviceId = await context.store.deviceId();
        await registerTransferDevice(supabase, context.userId, deviceId);
        const result = await receiveDeviceTransfers(context.store, supabase, context.userId, deviceId, () => active(context));
        const available = await listTransferDevices(supabase, context.userId, deviceId);
        const outgoing = await listOutgoingTransfers(supabase, context.userId, deviceId);
        const warnings = await context.store.transferWarnings();
        if (active(context)) {
          setDevices(available);
          setOutgoingTransfers(outgoing);
          setTransferWarnings(warnings);
          setSnapshot(previous => ({ ...previous, solves: result.solves || previous.solves, error: null, syncStatus: 'synced' }));
          if (result.received) {
            setTransferMessage(result.conflicts ? `Received ${result.received} transfer(s). ${result.conflicts} conflicting change(s) were kept locally; review your history.` : `Received ${result.received} transfer(s) and saved the results on this device.`);
            try { channel.current?.postMessage({ userId: context.userId }); } catch { /* Local changes are already saved. */ }
          }
        }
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
      if (active(context)) setSnapshot(previous => ({ ...previous, solves: result.solves, error: null, loading: false }));
      try { channel.current?.postMessage({ userId: context.userId }); } catch { /* Local changes are already saved. */ }
      return result.value;
    } catch (error) {
      if (active(context)) setSnapshot(previous => ({ ...previous, loading: false, error: 'Could not save solve history. Your previous results were preserved.' }));
      throw error;
    }
  }, [prepare]);
  const append = useCallback(imported => mutate(existing => ({ solves: [...existing, ...imported] })), [mutate]);
  const importBackup = useCallback((incoming, skipDuplicates) => mutate(existing => {
    const result = planBackupImport(incoming, existing, skipDuplicates);
    return { solves: [...existing, ...result.imported], value: result };
  }), [mutate]);
  const add = useCallback(solve => mutate(existing => ({ solves: [solve, ...existing] })), [mutate]);
  const update = useCallback((id, change) => mutate(existing => ({ solves: existing.map(solve => solve.id === id ? { ...solve, ...change } : solve) })), [mutate]);
  const remove = useCallback(id => mutate(existing => ({ solves: existing.filter(solve => solve.id !== id) })), [mutate]);

  const sendTransfer = useCallback(async recipients => {
    const context = current.current;
    if (!context?.userId || !active(context)) throw new Error('Sign in before sending results.');
    if (context.sending) throw new Error('A transfer is already being prepared.');
    context.sending = true;
    try {
      await prepare(context);
      const deviceId = await context.store.deviceId();
      await registerTransferDevice(supabase, context.userId, deviceId);
      const result = await sendDeviceTransfer(context.store, supabase, context.userId, deviceId, recipients, () => active(context));
      const solves = await context.store.existing();
      if (active(context)) {
        setSnapshot(previous => ({ ...previous, solves, error: null }));
        setTransferMessage(`Sent ${result.count} results to ${result.recipients} selected device(s). Check the waiting transfers below.`);
        void startSync(context).catch(() => {});
      }
      return result;
    } finally {
      context.sending = false;
      if (active(context)) {
        try {
          const [solves, warnings] = await Promise.all([context.store.existing(), context.store.transferWarnings()]);
          if (active(context)) { setSnapshot(previous => ({ ...previous, solves: solves || previous.solves })); setTransferWarnings(warnings); }
        } catch { /* The original transfer error remains visible to the caller. */ }
      }
    }
  }, [prepare, startSync]);

  const cancelTransfer = useCallback(async id => {
    const context = current.current;
    if (!context?.userId || !active(context)) throw new Error('Sign in before cancelling a transfer.');
    const deviceId = await context.store.deviceId();
    const cancelled = await cancelOutgoingTransfer(supabase, context.userId, deviceId, id);
    if (active(context)) { setOutgoingTransfers(previous => previous.filter(transfer => transfer.id !== id)); setTransferMessage(cancelled ? 'Transfer cancelled. Results on this device and existing cloud history were not deleted.' : 'The transfer was already completed or removed before it could be cancelled.'); }
  }, []);

  const clearTransferWarnings = useCallback(async () => {
    const context = current.current;
    if (!context?.userId || !active(context)) return;
    await context.store.clearTransferWarnings();
    if (active(context)) setTransferWarnings([]);
  }, []);

  useEffect(() => {
    if (auth.loading) return;
    const userId = auth.user?.id || null;
    const context = { active: true, userId, store: userId ? createAccountSolveStorage(userId) : guest.current, preparing: null, syncing: null, needsSync: false };
    current.current = context;
    setDevices([]);
    setOutgoingTransfers([]);
    setTransferMessage('');
    setTransferWarnings([]);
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

  return { ...snapshot, reload, append, importBackup, add, update, remove, devices, outgoingTransfers, transferMessage, transferWarnings, sendTransfer, cancelTransfer, clearTransferWarnings };
}
