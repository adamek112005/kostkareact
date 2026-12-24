import { Capacitor, registerPlugin } from '@capacitor/core';
import { useCallback, useEffect, useState } from 'react';

const rotation = registerPlugin('ScreenRotation');

export function useScreenRotation(enabled) {
  const [request, setRequest] = useState(null);
  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android' || !enabled) return;
    let active = true;
    let subscription;
    rotation.addListener('request', event => {
      if (active) setRequest(event.id ? event : null);
    }).then(handle => {
      if (!active) return handle.remove();
      subscription = handle;
      return rotation.watch({ enabled:true });
    }).catch(() => { if (active) setRequest(null); });
    return () => {
      active = false;
      setRequest(null);
      subscription?.remove();
      rotation.watch({ enabled:false }).catch(() => {});
    };
  }, [enabled]);

  const respond = useCallback((accept = false) => {
    if (!request) return;
    setRequest(null);
    rotation.respond({ id:request.id, accept:accept === true }).catch(() => {});
  }, [request]);
  // Decline through the same native path as Stay so holding the phone
  // sideways doesn't trigger another prompt after the timeout.
  useEffect(() => {
    if (!enabled || !request) return;
    const timeout = window.setTimeout(() => respond(false), 5000);
    return () => window.clearTimeout(timeout);
  }, [enabled, request, respond]);
  return { request:enabled ? request : null, respond };
}
