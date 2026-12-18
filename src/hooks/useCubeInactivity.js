import { useCallback, useEffect, useRef, useState } from 'react';
import { createCubeInactivityController } from '../domain/cubeInactivity.js';

export function useCubeInactivity(connected, subscribeMoves, disconnect) {
  const [seconds, setSeconds] = useState(null);
  const [resting, setResting] = useState(false);
  const controller = useRef(null);
  const disconnectRef = useRef(disconnect);
  disconnectRef.current = disconnect;

  useEffect(() => {
    if (!connected) return undefined;
    setSeconds(null);
    const current = createCubeInactivityController({ onWarning: setSeconds, onResting: setResting, onExpire: () => disconnectRef.current(), isVisible: () => document.visibilityState === 'visible' });
    controller.current = current;
    const onActivity = () => current.activity();
    const onVisibilityChange = () => current.check();
    const onPageShow = () => current.check();
    const unsubscribe = subscribeMoves(onActivity);
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel'];
    events.forEach(event => document.addEventListener(event, onActivity, { passive: true }));
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pageshow', onPageShow);
    current.start();
    return () => {
      current.stop();
      controller.current = null;
      unsubscribe();
      events.forEach(event => document.removeEventListener(event, onActivity));
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [connected, subscribeMoves]);

  useEffect(() => {
    if (!connected || seconds === null) return undefined;
    const interval = setInterval(() => controller.current?.check(), 250);
    return () => clearInterval(interval);
  }, [connected, seconds === null]);

  const confirm = useCallback(() => controller.current?.confirm(), []);
  return { seconds: connected ? seconds : null, resting: connected && resting, confirm };
}
