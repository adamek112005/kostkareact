import { useMemo } from 'react';
import { effectiveTime, summarizeSolves } from '../domain/statistics.js';
export default function Statistics({ solves }) {
  const stats = useMemo(() => summarizeSolves(solves), [solves]);
  const entries = [['Ukończone', stats.count], ['Najlepszy', stats.best], ['Najgorszy', stats.worst], ['Średnia', stats.mean],
    ['Mediana', stats.median], ['Odch. std.', stats.deviation], ['ao5', stats.ao5], ['ao12', stats.ao12],
    ['ao50', stats.ao50], ['ao100', stats.ao100], ['Najlepsze ao5', stats.bestAo5],
    ['Najlepsze ao12', stats.bestAo12], ['Średnie TPS', stats.tps], ['Średnio ruchów', stats.moves]];
  const chart = useMemo(() => {
    const values = solves.filter(solve => !solve.dnf).slice(0, 50).reverse().map(effectiveTime);
    if (values.length < 2) return '';
    const min = Math.min(...values), range = Math.max(...values) - min || 1;
    return values.map((value, i) => `${10 + i * 280 / (values.length - 1)},${42 - (value - min) * 34 / range}`).join(' ');
  }, [solves]);
  return <section className="card"><h2>Statystyki</h2><dl className="stats">
    {entries.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>{chart && <svg viewBox="0 0 300 50" width="100%" height="50" role="img" aria-label="Wykres ostatnich wyników"><polyline points={chart} fill="none" stroke="#2563eb" strokeWidth="2" /></svg>}</section>;
}
