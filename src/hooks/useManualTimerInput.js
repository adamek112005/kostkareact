import { useEffect, useRef, useState } from 'react';

export function useManualTimerInput(timer, modalOpen) {
  const [holding, setHolding] = useState(false);
  const latest = useRef({ timer, modalOpen });
  latest.current = { timer, modalOpen };

  useEffect(() => {
    let gesture = null;
    function cancel() {
      if (!gesture) return;
      clearTimeout(gesture.timeout);
      gesture = null;
      setHolding(false);
    }
    function down(event) {
      const { timer: current, modalOpen: blocked } = latest.current;
      if (current.status !== 'disconnected' || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
      if (event.target.closest('button, a, input, select, textarea, [role="dialog"], .modal-backdrop, .stats-overlay, [contenteditable="true"]')) return;
      if (current.phase === 'running') { if (current.manual) current.stopManual(); return; }
      if (blocked || current.generating || !current.scramble || event.target.closest('.cube3d-stage')) return;
      cancel();
      const start = { id: event.pointerId, x: event.clientX, y: event.clientY, timeout: null };
      gesture = start;
      setHolding(true);
      start.timeout = setTimeout(() => {
        if (gesture !== start) return;
        setHolding(false);
        latest.current.timer.startManual();
      }, 2000);
    }
    function move(event) {
      if (gesture && gesture.id === event.pointerId && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 15) cancel();
    }
    function end(event) { if (gesture && gesture.id === event.pointerId) cancel(); }
    function context(event) { if (gesture) event.preventDefault(); }
    document.addEventListener('pointerdown', down);
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
    document.addEventListener('contextmenu', context);
    window.addEventListener('blur', cancel);
    return () => { cancel(); document.removeEventListener('pointerdown', down); document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); document.removeEventListener('pointercancel', end); document.removeEventListener('contextmenu', context); window.removeEventListener('blur', cancel); };
  }, []);
  return holding;
}
