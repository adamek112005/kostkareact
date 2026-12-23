import { useLayoutEffect, useRef, useState } from 'react';
import { confirmationMs, createShortcutReader } from '../domain/cubeShortcuts.js';

export function useCubeShortcuts(timer, config, blocked, onAction, notices) {
  const [pending, setPending] = useState(null);
  const reader = useRef(null);
  const action = useRef(onAction);
  useLayoutEffect(() => { action.current = onAction; });
  const active = !blocked && timer.phase === 'scrambling' && !timer.generating;
  const subscribe = timer.subscribeShortcuts;
  useLayoutEffect(() => {
    if (!active || !subscribe) return;
    let timeout;
    const input = createShortcutReader(config, value => {
      clearTimeout(timeout);
      setPending(value);
      if (value) timeout = setTimeout(input.clear, confirmationMs);
    }, value => action.current(value), () => {
      const hide = notices?.current?.querySelector('.notice:is(:not([data-hidden="true"]),[role="alert"]) > [data-dismiss-notice]');
      if (!hide) return false;
      hide.click();
      return true;
    }, timer.recordShortcut);
    reader.current = input;
    const unsubscribe = subscribe(event => input.push(document.hidden ? null : event));
    document.addEventListener('visibilitychange', input.clear);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', input.clear);
      input.clear();
      reader.current = null;
    };
  }, [active, subscribe, config, timer.scramble, notices, timer.recordShortcut]);
  return { pending:active ? pending : null, cancel:() => reader.current?.clear() };
}
