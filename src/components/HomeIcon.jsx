const paths = {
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
    strokeLinecap="round" strokeLinejoin="round" strokeWidth={name === 'Dots' ? 4 : 2}>
    {name === 'Ring' ? <>
      <circle cx="12" cy="12" r="9" opacity=".25" />
      <circle cx="12" cy="12" r="9" transform="rotate(-90 12 12)" pathLength="100" strokeDasharray={`${value ?? 0} 100`} />
    </> : <path d={paths[name]} transform={reverse ? 'rotate(180 12 12)' : undefined} />}
  </svg>;
}
