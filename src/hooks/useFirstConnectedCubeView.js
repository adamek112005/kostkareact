import { useEffect, useRef } from 'react';

const FIRST_CONNECTION_KEY = 'cube_first_connection_3d_selected';

export function useFirstConnectedCubeView(status, setCubeView, storage) {
  const checked = useRef(false);
  useEffect(() => {
    if (status !== 'connected' || checked.current) return;
    checked.current = true;
    try {
      const store = storage ?? globalThis.localStorage;
      if (store?.getItem(FIRST_CONNECTION_KEY) === 'true') return;
      store?.setItem(FIRST_CONNECTION_KEY, 'true');
    } catch { /* Use the first-connection behavior for this session. */ }
    setCubeView('3D');
  }, [status, setCubeView, storage]);
}
