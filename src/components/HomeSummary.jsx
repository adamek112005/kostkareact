import TileFrame from './TileFrame.jsx';
import { EXAMPLE_VALUES, EXAMPLE_CHART, metricFor, tileLabel, tileContent, tileKey } from '../domain/homeLayout.js';
import { calculateSolveMetrics } from '../domain/solveMetrics.js';
import { formatSolveTime } from '../domain/statistics.js';
import SolveStageChart from './SolveStageChart.jsx';

function latestValue(kind, solve) {
  if (!solve) return '—';
  if (kind === 'Last') return formatSolveTime(solve);
  if (solve.manual) return '—';
  if (kind === 'Moves') return solve.count ?? '—';
  const metrics = calculateSolveMetrics(solve);
  if (kind === 'TPS') return metrics.tps?.toFixed(2) ?? '—';
  return metrics.fluency == null ? '—' : metrics.fluency + '%';
}

export default function HomeSummary({ profile, item, chart, editing, solves, summaries, openSolve, openSummary, openList }) {
  const { tiles } = profile;
  const placement = profile.home.items.chart?.placement || 'center';
  const latest = solves[0];
  const visible = tiles.order.filter(id => tiles.visible.includes(id));
  const split = Math.ceil(visible.length / 2);
  const reserveChart = !profile.home.items.chart?.hidden;
  const data = chart || (editing ? EXAMPLE_CHART : null);
  // Shaped tiles follow row order across the two sides. Keep the original
  // column ordering for existing layouts with rectangular tiles.
  const paired = visible.some(id => ['square','diamond','circle'].includes(profile.home.items[tileKey(id)]?.tileShape));
  const singleGroup = paired && (!reserveChart || placement !== 'center');
  const left = singleGroup ? visible : paired ? visible.filter((_,i) => i % 2 === 0) : visible.slice(0,split);
  const right = singleGroup ? [] : paired ? visible.filter((_,i) => i % 2 !== 0) : visible.slice(split);
  function tile(id) {
    const content = tileContent(profile, id);
    const kind = metricFor(tiles, id);
    const label = tileLabel(profile,id);
    const style = profile.home.items[tileKey(id)];
    const frame = <TileFrame shape={style?.tileShape} radius={style?.radius} />;
    if (kind === 'Text') return <div key={id} {...item(tileKey(id), { '--individual-tile-bg': tiles.colors[id] })}
      className="solve-overview-tile static-tile">{frame}<strong>{label}</strong></div>;
    const summary = summaries[kind];
    const value = editing && !latest ? EXAMPLE_VALUES[kind] :
      summary?.value ?? (kind === 'Solves' ? solves.length : latestValue(kind, latest));
    function open() {
      if (kind === 'Solves') openList();
      else if (kind === 'Best' && summary.items.length) openSolve(summary.items[0].solve.id);
      else if (summary) openSummary(kind);
      else if (latest) openSolve(latest.id);
    }
    return <button key={id} {...item(tileKey(id), { '--individual-tile-bg': tiles.colors[id] })}
      className="solve-overview-tile" aria-label={`${label}: ${value}`} onClick={open}>
      {frame}
      {content.name && <span>{label}</span>}
      {content.value && <strong>{value}</strong>}
    </button>;
  }
  if (!visible.length && !reserveChart) return null;
  return <section className={`solve-overview${reserveChart ? ' has-chart' : ''}`} data-shaped={paired || undefined} data-placement={reserveChart ? placement : undefined} aria-label="Solve summary">
    <div className="solve-overview-side">{left.map(tile)}</div>
    {reserveChart && (data
      ? <SolveStageChart homeProps={item('chart')} solve={latest} chartData={data} onOpen={() => openSolve(latest?.id)} />
      : <div className="stage-chart chart-space" aria-hidden="true">
          <div className="stage-chart-content"><span {...item('chart')} className="stage-chart-button">
            <svg className="stage-chart-graphic" viewBox="0 0 120 120" />
          </span></div>
        </div>)}
    {!singleGroup && <div className="solve-overview-side">{right.map(tile)}</div>}
  </section>;
}
