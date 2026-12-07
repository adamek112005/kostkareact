import { useEffect } from 'react';

export function useScreenWakeLock() {
  useEffect(() => {
    if (!navigator.wakeLock?.request) return undefined;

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
      } catch {
        // The browser may deny the request or the device may not support it.
      } finally {
        requesting = false;
        if (retryWhenReady) {
          retryWhenReady = false;
          acquire();
        }
      }
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'visible') {
        if (requesting) retryWhenReady = true;
        else acquire();
      }
      else if (lock) {
        const previous = lock;
        lock = null;
        previous.release().catch(() => {});
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('pointerdown', acquire);
    window.addEventListener('pageshow', acquire);
    acquire();

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('pointerdown', acquire);
      window.removeEventListener('pageshow', acquire);
      if (lock) lock.release().catch(() => {});
    };
  }, []);
}
