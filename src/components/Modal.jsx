import HomeIcon from './HomeIcon.jsx';
import { useEffect, useRef } from 'react';

export default function Modal({ style, title, onClose, children, showHeader = true, className = '', backdropClassName = '' }) {
  const dialog = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement;
    const node = dialog.current;
    const obscured = [];
    // Only hide siblings along this dialog's ancestor chain. A nested
    // confirmation must leave the parent usable when it closes.
    for (let child = node; child?.parentElement && child.parentElement !== document.body; child = child.parentElement) {
      for (const other of child.parentElement.children) {
        if (other !== child && !other.inert && !other.matches('.modal-backdrop')) {
          other.inert = true;
          obscured.push(other);
        }
      }
    }
    node.focus();
    const onKey = event => {
      if (event.key !== 'Escape' && event.key !== 'Tab') return;
      const dialogs = document.querySelectorAll('.modal-window[role="dialog"]');
      if (dialogs[dialogs.length - 1] !== dialog.current) return;
      if (event.key === 'Tab') {
        const targets = [...node.querySelectorAll('button, a[href], input, select, textarea, summary, [tabindex]')]
          .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length);
        const current = targets.indexOf(document.activeElement);
        if (current < 0 || (event.shiftKey ? current === 0 : current === targets.length - 1)) {
          event.preventDefault();
          (targets.at(event.shiftKey ? -1 : 0) || node).focus();
        }
        return;
      }
      event.stopImmediatePropagation();
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); for (const el of obscured) el.inert = false; previous?.focus?.(); };
  }, []);
  return <div className={`modal-backdrop ${backdropClassName}`} onClick={onClose}><section style={style} className={`modal-window ${className}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={dialog} onClick={event => event.stopPropagation()}>{showHeader && <div className="section-heading"><h2>{title}</h2><button aria-label={`Close ${title}`} onClick={onClose}><HomeIcon name="Close" /></button></div>}{children}</section></div>;
}
