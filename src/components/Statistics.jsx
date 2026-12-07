import { memo, useMemo } from 'react';
import { effectiveTime, summarizeSolves } from '../domain/statistics.js';
import { calculateSolveMetrics } from '../domain/solveMetrics.js';
function Statistics({ solves }) {
  const stats = useMemo(() => summarizeSolves(solves), [solves]);
  const averageFluency = useMemo(() => {
    const values = solves.filter(solve => !solve.dnf).map(solve => calculateSolveMetrics(solve).fluency).filter(Number.isFinite);
    return values.length ? `${(values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1)}%` : '—';
  }, [solves]);
  const entries = [['Solves', stats.count], ['Best', stats.best], ['Worst', stats.worst], ['Mean', stats.mean],
    ['Median', stats.median], ['Std. dev.', stats.deviation], ['ao5', stats.ao5], ['ao12', stats.ao12],
    ['ao50', stats.ao50], ['ao100', stats.ao100], ['Best ao5', stats.bestAo5],
    ['Best ao12', stats.bestAo12], ['Average TPS', stats.tps], ['Average moves', stats.moves], ['Average Fluency', averageFluency]];
  const chart = useMemo(() => {
    const values = solves.filter(solve => !solve.dnf).slice(0, 50).reverse().map(effectiveTime);
    if (values.length < 2) return '';
    const min = Math.min(...values), range = Math.max(...values) - min || 1;
    return values.map((value, i) => `${10 + i * 280 / (values.length - 1)},${42 - (value - min) * 34 / range}`).join(' ');
  }, [solves]);
  return <section className="card"><dl className="stats">
    {entries.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>{chart && <svg viewBox="0 0 300 50" width="100%" height="50" role="img" aria-label="Recent solve times"><polyline points={chart} fill="none" stroke="var(--accent)" strokeWidth="2" /></svg>}</section>;
}
export default memo(Statistics);
