import { Capacitor } from '@capacitor/core';
import { NativeUtilities } from './nativeUtilities.js';

let nativeQueue = Promise.resolve();
function setNativeScreenLock(plugin, enabled) {
  nativeQueue = nativeQueue.catch(() => {}).then(() => plugin.setKeepScreenOn({ enabled }));
  return nativeQueue.catch(() => {});
}

export function startScreenWakeLock(enabled, { navigator = globalThis.navigator, document = globalThis.document, window = globalThis.window, platform = Capacitor.getPlatform(), native = NativeUtilities } = {}) {
  if (platform === 'android') {
    if (!enabled) return undefined;
    void setNativeScreenLock(native, true);
    return () => { void setNativeScreenLock(native, false); };
  }
  if (!enabled || !navigator?.wakeLock?.request || !document || !window) return undefined;
  let active = true;
  let lock = null;
  let requesting = false;
  let retryWhenReady = false;

  async function acquire() {
    if (!active || document.visibilityState !== 'visible' || lock || requesting) return;
    requesting = true;
    try {
      const acquired = await navigator.wakeLock.request('screen');
      if (!active || document.visibilityState !== 'visible') {
        await acquired.release();
        return;
      }
      lock = acquired;
      acquired.addEventListener('release', () => { if (lock === acquired) lock = null; }, { once: true });
    } catch { /* The browser may deny the request or not support it. */ }
    finally {
      requesting = false;
      if (retryWhenReady) { retryWhenReady = false; void acquire(); }
    }
  }
  function onVisibilityChange() {
    if (document.visibilityState === 'visible') {
      if (requesting) retryWhenReady = true;
      else void acquire();
    } else if (lock) {
      const previous = lock;
      lock = null;
      void previous.release().catch(() => {});
    }
  }
  document.addEventListener('visibilitychange', onVisibilityChange);
  document.addEventListener('pointerdown', acquire);
  window.addEventListener('pageshow', acquire);
  void acquire();
  return () => {
    active = false;
    document.removeEventListener('visibilitychange', onVisibilityChange);
    document.removeEventListener('pointerdown', acquire);
    window.removeEventListener('pageshow', acquire);
    if (lock) void lock.release().catch(() => {});
  };
}
