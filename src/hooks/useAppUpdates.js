import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { parseAvailableUpdate, UPDATE_METADATA_URL } from '../domain/appUpdates.js';

const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
const VERSION_CODE = Number(import.meta.env?.VITE_ANDROID_VERSION_CODE || 1);

export function useAppUpdates(enabled = true) {
  const [update, setUpdate] = useState(null);
  useEffect(() => {
    if (!enabled || Capacitor.getPlatform() !== 'android') return undefined;
    let active = true, inFlight = false, controller;
    async function check() {
      if (inFlight || document.visibilityState === 'hidden' || navigator.onLine === false) return;
      inFlight = true;
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(UPDATE_METADATA_URL, { cache: 'no-store', signal: controller.signal, credentials: 'omit' });
        if (!response.ok) return;
        const next = parseAvailableUpdate(await response.json(), VERSION_CODE);
        if (active) setUpdate(next);
      } catch { /* Offline or invalid metadata must never interrupt a solve. */ }
      finally { clearTimeout(timeout); inFlight = false; }
    }
    void check();
    const interval = setInterval(check, CHECK_INTERVAL_MS);
    window.addEventListener('online', check);
    window.addEventListener('focus', check);
    return () => { active = false; controller?.abort(); clearInterval(interval); window.removeEventListener('online', check); window.removeEventListener('focus', check); };
  }, [enabled]);
  return update;
}
