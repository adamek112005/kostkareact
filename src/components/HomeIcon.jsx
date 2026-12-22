const paths = {
  Pencil: 'M15 5l4 4M4 16 17 3a2 2 0 0 1 3 3L7 19l-4 1zM12 21h9',
  Upload: 'M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5',
  Transfer: 'M3 7h17l-4-4M21 17H4l4 4',
  Archive: 'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
  Merge: 'M5 21v-3c0-5 7-4 7-10V3m-4 4 4-4 4 4M19 21v-3c0-3-3-4-4-5',
  Folder:'M2 7V5a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z',
  Plus:'M12 4v16M4 12h16',
  Close: 'M5 5l14 14M19 5 5 19',
  Arrow: 'M20 12H4m7-7-7 7 7 7',
  Up: 'M12 20V4m-7 7 7-7 7 7',
  More: 'M12 5h.1M12 12h.1M12 19h.1',
  Info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.3',
  Alert: 'M10 5q2-4 4 0l8 13q1 3-2 3H4q-3 0-2-3zM12 10v4m0 3v.2',
  Lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  Trash: 'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7',
  Crown: 'M3 6l5 4 4-7 4 7 5-4-2 11H5zM6 21h12',
  Play: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M10 8l6 4-6 4z',
  Check: 'M4 12l5 5L20 6',
  Download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  Bolt: 'M14 2 4 14h7l-1 8 10-12h-7z',
  Gear: 'M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  Dots: 'M5 12h.2M12 12h.2M19 12h.2',
  Gauge: 'M3 17a10 10 0 0 1 18 0M12 16l5-7M6 17h12',
  Bluetooth: 'M5 6l13 11-6 5V2l6 5L5 18',
  Signal: 'M2 8q10-9 20 0M6 12q6-5 12 0M9 16q3-3 6 0M12 20h.1',
  Cube: 'M12 2 2 7v10l10 5 10-5V7zM2 7l10 5 10-5M12 12v10',
  Restart: 'M4 5v6h6M4 11a8 8 0 1 1 2 7',
  Bars: 'M5 20v-6m7 6V4m7 16V9',
  Pie: 'M10 3a9 9 0 1 0 11 11H10zM14 2v8h8a9 9 0 0 0-8-8',
  List: 'M4 6h.1M4 12h.1M4 18h.1M9 6h11M9 12h11M9 18h11',
  Chevron: 'M15 5l-7 7 7 7',
};
export default function HomeIcon({ name, reverse, value, children }) {
  if (!paths[name] && name !== 'Ring') return children ?? null;
  return <svg className="home-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeLinecap="round" strokeLinejoin="round" strokeWidth={['Dots','More'].includes(name) ? 3.5 : 1.9}>
    {name === 'Ring' ? <>
      <circle cx="12" cy="12" r="9" opacity=".25" />
      <circle cx="12" cy="12" r="9" transform="rotate(-90 12 12)" pathLength="100" strokeDasharray={`${value ?? 0} 100`} />
    </> : <path d={paths[name]} transform={reverse ? 'rotate(180 12 12)' : undefined} />}
  </svg>;
}
