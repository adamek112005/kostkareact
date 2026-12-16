import { useEffect, useMemo, useRef, useState } from 'react';
import { formatSolveTime } from '../domain/statistics.js';
import { chartEntries, chartGeometry, zoomChartView } from '../domain/statisticsChart.js';

const metricLabels = { single: 'Single', ao5: 'ao5', ao12: 'ao12', ao50: 'ao50', ao100: 'ao100' };

export default function ProgressChart({ solves }) {
  const [range, setRange] = useState('50');
  const [customRange, setCustomRange] = useState('50');
  const [metric, setMetric] = useState('single');
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState(1);
  const [selection, setSelection] = useState(null);
  const drag = useRef(null);
  const pointers = useRef(new Map());
  const chartRef = useRef(null);
  const viewRef = useRef({ length: 0, zoom: 1, offset: 1 });
  const parsedCustom = Number(customRange);
  const count = range === 'all' ? 'all' : range === 'custom' ? (Number.isSafeInteger(parsedCustom) && parsedCustom > 0 ? Math.min(parsedCustom, 1000000) : 50) : Number(range);
  const entries = useMemo(() => chartEntries(solves, count, metric).filter(entry => entry.status !== 'dnf'), [solves, count, metric]);
  const maxZoom = Math.max(1, entries.length / 2);
  const currentZoom = Math.min(zoom, maxZoom);
  const visibleCount = Math.min(entries.length, Math.max(2, Math.ceil(entries.length / currentZoom)));
  const availableOffset = entries.length - visibleCount;
  viewRef.current = { length: entries.length, zoom: currentZoom, offset };
  const start = Math.round(offset * availableOffset);
  const visible = useMemo(() => entries.slice(start, start + visibleCount), [entries, start, visibleCount]);
  const geometry = useMemo(() => chartGeometry(visible), [visible]);
  const selectedIndex = Math.max(0, visible.findIndex(entry => entry.number === selection));
  const selected = selection === null || !visible.some(entry => entry.number === selection) ? visible.at(-1) : visible[selectedIndex];
  const best = visible.reduce((result, entry) => Number.isFinite(entry.time) ? Math.min(result, entry.time) : result, Infinity);
  const valueLabel = entry => !entry ? '—' : entry.status === 'dnf' ? 'DNF' : entry.status === 'unavailable' ? '—' : metric === 'single' ? `${formatSolveTime(entry.solve)}s` : `${entry.time.toFixed(2)}s`;

  function applyView(next) {
    viewRef.current = { ...viewRef.current, ...next };
    setZoom(next.zoom);
    setOffset(next.offset);
    setSelection(null);
  }
  function resetView() { applyView({ zoom: 1, offset: 1 }); }

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    function onWheel(event) {
      if (!event.deltaY) return;
      event.preventDefault();
      const bounds = chart.getBoundingClientRect();
      const anchor = (event.clientX - bounds.left) / bounds.width;
      const { length, zoom: current, offset: position } = viewRef.current;
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * bounds.height : event.deltaY;
      applyView(zoomChartView(length, current, position, Math.exp(-Math.max(-200, Math.min(200, delta)) * .005), anchor));
    }
    chart.addEventListener('wheel', onWheel, { passive: false });
    return () => chart.removeEventListener('wheel', onWheel);
  }, [entries.length > 0]);
  function selectAt(event) {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.round(Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * (visible.length - 1));
    setSelection(visible[index]?.number ?? null);
  }
  function onKeyDown(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const current = visible.findIndex(entry => entry.number === selected?.number);
    const index = Math.max(0, Math.min(visible.length - 1, current + (event.key === 'ArrowLeft' ? -1 : 1)));
    setSelection(visible[index]?.number ?? null);
  }
  function changeZoom(factor) {
    setZoom(value => Math.max(1, Math.min(maxZoom, value * factor)));
    setSelection(null);
  }

  function onPointerDown(event) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) {
      drag.current = { mode: 'drag', x: event.clientX, offset: viewRef.current.offset, moved: false };
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const box = event.currentTarget.getBoundingClientRect();
      const midpoint = (a.x + b.x) / 2;
      drag.current = { mode: 'pinch', distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), midpoint, width: box.width, anchor: (midpoint - box.left) / box.width, view: { ...viewRef.current } };
    } else {
      drag.current = { mode: 'suppressed' };
    }
  }

  function onPointerMove(event) {
    if (!drag.current) { if (event.pointerType === 'mouse') selectAt(event); return; }
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const gesture = drag.current;
    if (gesture.mode === 'pinch' && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const view = zoomChartView(gesture.view.length, gesture.view.zoom, gesture.view.offset, distance / gesture.distance, gesture.anchor);
      const shown = Math.min(gesture.view.length, Math.max(2, Math.ceil(gesture.view.length / view.zoom)));
      const remaining = gesture.view.length - shown;
      if (remaining > 0) view.offset = Math.max(0, Math.min(1, view.offset - (((a.x + b.x) / 2) - gesture.midpoint) / gesture.width * shown / remaining));
      applyView(view);
    } else if (gesture.mode === 'drag') {
      const dx = event.clientX - gesture.x;
      if (Math.abs(dx) > 5) gesture.moved = true;
      if (gesture.moved && availableOffset > 0) {
        const width = event.currentTarget.getBoundingClientRect().width;
        const nextOffset = Math.max(0, Math.min(1, gesture.offset - dx / width * visibleCount / availableOffset));
        viewRef.current.offset = nextOffset;
        setOffset(nextOffset);
        setSelection(null);
      }
    }
  }

  function onPointerEnd(event, cancelled = false) {
    if (!pointers.current.has(event.pointerId)) return;
    if (!cancelled && pointers.current.size === 1 && drag.current?.mode === 'drag' && !drag.current.moved) selectAt(event);
    pointers.current.delete(event.pointerId);
    if (pointers.current.size === 0) drag.current = null;
    else drag.current = { mode: 'suppressed' };
  }

  return <section className="stats-progress card">
    <div className="stats-section-heading"><div><h3>Progress</h3><span className="stats-caption">{metricLabels[metric]} · seconds</span></div></div>
    <div className="stats-chart-controls">
      <label title="Sessions will be available later">Session<select disabled value="all" aria-label="Session (coming soon)"><option value="all">All</option></select></label>
      <label>Statistic<select value={metric} onChange={event => { setMetric(event.target.value); resetView(); }}>{Object.entries(metricLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Results<select value={range} onChange={event => { setRange(event.target.value); resetView(); }}><option value="50">Last 50</option><option value="100">Last 100</option><option value="500">Last 500</option><option value="1000">Last 1000</option><option value="all">All</option><option value="custom">Custom</option></select></label>
      {range === 'custom' && <label>Last results<input type="number" min="1" max="1000000" step="1" value={customRange} onChange={event => { setCustomRange(event.target.value); resetView(); }} /></label>}
    </div>
    {!entries.length ? <p className="stats-empty">{solves.length ? 'No results to display in this range.' : 'Complete a solve to see your progress.'}</p> : <>
      <div className="stats-chart-zoom"><span>Drag to move · scroll or pinch to zoom</span><div><button type="button" onClick={() => changeZoom(.5)} disabled={currentZoom <= 1} aria-label="Zoom out">−</button><button type="button" onClick={resetView} disabled={currentZoom <= 1}>Reset</button><button type="button" onClick={() => changeZoom(2)} disabled={currentZoom >= maxZoom} aria-label="Zoom in">+</button></div></div>
      <div className="stats-graph"><div className="stats-y-labels"><span>{geometry.max.toFixed(1)}s</span><span>{((geometry.min + geometry.max) / 2).toFixed(1)}s</span><span>{geometry.min.toFixed(1)}s</span></div>
        <svg ref={chartRef} viewBox="-8 -2 616 164" preserveAspectRatio="none" role="slider" tabIndex="0" aria-label={`${metricLabels[metric]} progress. Use arrow keys to select a result.`} aria-valuemin="1" aria-valuemax={visible.length} aria-valuenow={Math.max(1, visible.findIndex(entry => entry.number === selected?.number) + 1)} aria-valuetext={selected ? `Solve ${selected.number}: ${valueLabel(selected)}` : ''} onKeyDown={onKeyDown}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={event => onPointerEnd(event)} onPointerCancel={event => onPointerEnd(event, true)} onLostPointerCapture={event => onPointerEnd(event, true)}>
          {[10, 80, 150].map(y => <line key={y} x1="0" x2="600" y1={y} y2={y} className="stats-grid-line" vectorEffect="non-scaling-stroke" />)}
          {geometry.segments.map((segment, i) => <polyline key={i} points={segment.map(point => `${point.x},${point.y}`).join(' ')} className="stats-chart-line" vectorEffect="non-scaling-stroke" />)}
          {geometry.points.filter((point, index) => point.status === 'valid' && (geometry.points.length <= 500 || point.number === selected?.number || index % Math.ceil(geometry.points.length / 300) === 0)).map(point => <circle key={point.number} cx={point.x} cy={point.y} r={2.5} className="stats-chart-point" vectorEffect="non-scaling-stroke" />)}
        </svg></div>
      <div className="stats-x-labels"><span>#{visible[0].number}</span><span>Solves</span><span>#{visible.at(-1).number}</span></div>
      <div className="stats-chart-foot"><span>{selected ? <>#{selected.number} <strong>{valueLabel(selected)}</strong></> : '—'}</span><span>Best in view <strong>{Number.isFinite(best) ? `${best.toFixed(2)}s` : '—'}</strong></span></div>
      {metric !== 'single' && <p className="stats-chart-note">Each average uses the preceding solves, including those outside the selected range.</p>}
      {metric !== 'single' && visible.some(entry => entry.status === 'unavailable') && <p className="stats-chart-note">Some averages need more valid solve data.</p>}
    </>}
  </section>;
}
