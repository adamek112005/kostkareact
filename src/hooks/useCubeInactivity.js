import { useCallback, useEffect, useRef, useState } from 'react';
import { createCubeInactivityController } from '../domain/cubeInactivity.js';

export function useCubeInactivity(connected, subscribeMoves, disconnect) {
  const [seconds, setSeconds] = useState(null);
  const controller = useRef(null);
  const disconnectRef = useRef(disconnect);
  disconnectRef.current = disconnect;

  useEffect(() => {
    if (!connected) return undefined;
    setSeconds(null);
    const current = createCubeInactivityController({ onWarning: setSeconds, onExpire: () => disconnectRef.current() });
    controller.current = current;
    const onActivity = () => current.activity();
    const onVisibilityChange = () => { if (document.visibilityState === 'visible') current.check(); };
    const unsubscribe = subscribeMoves(onActivity);
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel'];
    events.forEach(event => document.addEventListener(event, onActivity, { passive: true }));
    document.addEventListener('visibilitychange', onVisibilityChange);
    current.start();
    return () => {
      current.stop();
      controller.current = null;
      unsubscribe();
      events.forEach(event => document.removeEventListener(event, onActivity));
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [connected, subscribeMoves]);

  useEffect(() => {
    if (!connected || seconds === null) return undefined;
    const interval = setInterval(() => controller.current?.check(), 250);
    return () => clearInterval(interval);
  }, [connected, seconds === null]);

  const confirm = useCallback(() => controller.current?.confirm(), []);
  return { seconds: connected ? seconds : null, confirm };
}
