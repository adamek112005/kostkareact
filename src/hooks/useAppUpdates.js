import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { parseAvailableUpdate, UPDATE_METADATA_URL } from '../domain/appUpdates.js';

const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
const VERSION_CODE = Number(import.meta.env?.VITE_ANDROID_VERSION_CODE || 1);

export function useAppUpdates(enabled = true) {
  const [update, setUpdate] = useState(null);
  const due = useRef(0);
  useEffect(() => {
    if (!enabled || Capacitor.getPlatform() !== 'android') return undefined;
    let active = true, inFlight = false, controller, schedule;
    async function check() {
      if (inFlight || document.visibilityState === 'hidden' || navigator.onLine === false) return;
      clearTimeout(schedule);
      const remaining = due.current - Date.now();
      if (remaining > 0) { schedule = setTimeout(check, remaining); return; }
      inFlight = true;
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(UPDATE_METADATA_URL, { cache: 'no-store', signal: controller.signal, credentials: 'omit' });
        if (!response.ok) throw new Error('Update service unavailable');
        const next = parseAvailableUpdate(await response.json(), VERSION_CODE);
        if (active) {
          due.current = Date.now() + CHECK_INTERVAL_MS;
          setUpdate(next);
        }
      } catch {
        if (active) due.current = Date.now() + 15 * 60 * 1000;
      } finally {
        clearTimeout(timeout); inFlight = false;
        if (active) schedule = setTimeout(check, Math.max(1000, due.current - Date.now()));
      }
    }
    void check();
    document.addEventListener?.('visibilitychange', check);
    window.addEventListener('online', check);
    window.addEventListener('focus', check);
    return () => { active = false; controller?.abort(); clearTimeout(schedule); document.removeEventListener?.('visibilitychange', check); window.removeEventListener('online', check); window.removeEventListener('focus', check); };
  }, [enabled]);
  return update;
}
