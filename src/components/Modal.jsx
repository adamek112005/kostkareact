import HomeIcon from './HomeIcon.jsx';
import { useEffect, useRef } from 'react';

export default function Modal({ style, title, onClose, children, showHeader = true, className = '', backdropClassName = '' }) {
  const dialog = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.focus();
    const onKey = event => {
      if (event.key !== 'Escape') return;
      const dialogs = document.querySelectorAll('.modal-window[role="dialog"]');
      if (dialogs[dialogs.length - 1] !== dialog.current) return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); previous?.focus?.(); };
  }, [onClose]);
  return <div className={`modal-backdrop ${backdropClassName}`} onClick={onClose}><section style={style} className={`modal-window ${className}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={dialog} onClick={event => event.stopPropagation()}>{showHeader && <div className="section-heading"><h2>{title}</h2><button aria-label={`Close ${title}`} onClick={onClose}><HomeIcon name="Close" /></button></div>}{children}</section></div>;
}
