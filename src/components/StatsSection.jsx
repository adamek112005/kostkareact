import { useId, useState } from 'react';

const symbols = {
  progress: 'M3 19h18M3 14l6-6 4 4 7-8',
  improvement: 'M3 17l7-7 4 4 7-9M14 5h7v7',
  cfop: 'M3 5h13v3H3zM3 11h18v3H3zM3 17h9v3H3z',
  algorithms: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  practice: 'M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5M12 12l9-9m-4 0v4h4',
  coverage: 'M21 12a9 9 0 1 1-9-9v9zM16 3v5h5q-1-4-5-5z',
  averages: 'M3 6h18M3 12h12M3 18h16',
  records: 'M4 5a10 10 0 1 1-1 12M4 2v5h5M12 7v5l3 2',
  consistency: 'M3 20h18 M5 16v-3h2v3z M11 16V9h2v7z M17 16V4h2v12z',
  penalties: 'M12 2l9 4v5q0 7-9 11Q3 18 3 11V6Z',
  sessions: 'M7 3v4 M17 3v4 M3 10h18 M3 5h18v16H3z M7 14h2 M12 14h2 M7 17h2',
  'other-records': 'M2 5h8l2 3h10v12H2z',
};

export default function StatsSection({ name, title, caption, nested = false, className = '', defaultOpen = name !== 'details', initiallyExpanded, action, children }) {
  const panel = useId();
  const key = 'cubert.stats.open.v1.' + name;
  const [open, setOpen] = useState(() => {
    if (initiallyExpanded) return true;
    try {
      const saved = localStorage.getItem(key);
      if (saved === 'true' || saved === 'false') return saved === 'true';
    } catch { /* Storage may be disabled. */ }
    return defaultOpen;
  });
  function toggle() {
    setOpen(!open);
    try { localStorage.setItem(key, String(!open)); }
    catch { /* Keep the current selection in React. */ }
  }
  const Heading = nested ? 'h4' : 'h3';
  return <section className={'stats-fold ' + className}>
    <Heading>{action && <span className="stats-action">{action}</span>}
      <button type="button" className="stats-toggle" aria-expanded={open} aria-controls={panel} onClick={toggle}>
        <span>{symbols[name] && <svg className="group-symbol" width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">
          <path d={symbols[name]} stroke="currentColor" fill="none" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
        </svg>}{title}</span>
        {caption && <span className="stats-caption">{caption}</span>}
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </Heading>
    <div id={panel} className="stats-fold-panel" inert={!open} aria-hidden={!open}>
      <div>{children}</div>
    </div>
  </section>;
}
