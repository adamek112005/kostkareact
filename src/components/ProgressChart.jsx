import StatsSection from './StatsSection.jsx';
import Modal from './Modal.jsx';
import HomeIcon from './HomeIcon.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatSolveTime } from '../domain/statistics.js';
import { chartEntries, chartGeometry, zoomChartView } from '../domain/statisticsChart.js';

const metricLabels = { single: 'Single', ao5: 'ao5', ao12: 'ao12', ao50: 'ao50', ao100: 'ao100' };

const sources = { all: 'All solves', cube: 'Smart cube', manual: 'Manual' };
const styles = { area: 'Shaded line', line: 'Line', dots: 'Points' };
const ranges = { follow: 'Follow Statistics', all: 'All results', 50: 'Last 50', 100: 'Last 100', 500: 'Last 500', 1000: 'Last 1000', custom: 'Custom' };
const defaults = { metric: 'single', source: 'all', style: 'area', range: 'follow', custom: '100' };
const storageKey = 'cubert.stats.progress.v1';

function readOptions() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    const options = { ...defaults };
    for (const [key, choices] of Object.entries({ metric: metricLabels, source: sources, style: styles, range: ranges })) {
      if (typeof saved?.[key] === 'string' && Object.hasOwn(choices, saved[key])) options[key] = saved[key];
    }
    if (/^[1-9]\d{0,5}$|^1000000$/.test(saved?.custom)) options.custom = String(saved.custom);
    return options;
  } catch { return defaults; }
}

function ChartOptions({ options, onApply, onClose }) {
  const [draft, setDraft] = useState(options);
  const field = (key, title, choices) => <label>{title}
    <select value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })}>
      {Object.entries(choices).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
    </select>
  </label>;
  return <Modal title="Chart settings" className="progress-settings" onClose={onClose}>
    <form onSubmit={e => { e.preventDefault(); onApply(draft); }}>
      {field('metric', 'Statistic', metricLabels)}
      {field('source', 'Source', sources)}
      {field('range', 'Results', ranges)}
      {draft.range === 'custom' && <label>Latest attempts
        <input type="number" inputMode="numeric" min="1" max="1000000" required value={draft.custom}
          onChange={e => setDraft({ ...draft, custom: e.target.value })} /></label>}
      {field('style', 'Chart style', styles)}
      <small>These settings apply to Progress only. DNF times stay hidden. Pinch or scroll to zoom, drag to pan, or use the controls below the chart.</small>
      <div><button type="button" onClick={() => setDraft(defaults)}>Reset</button>
        <button className="primary" type="submit">Apply</button></div>
    </form>
  </Modal>;
}

export default function ProgressChart({ solves, request, count }) {
  const [options, setOptions] = useState(readOptions);
  const [editing, setEditing] = useState(false);
  const close = useCallback(() => setEditing(false), []);
  const { metric, source, style, range, custom } = options;
  const limit = range === 'follow' ? count : range === 'custom' ? custom : range;
  function apply(next) {
    setOptions(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Session only */ }
    resetView();
    close();
  }
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState(1);
  const [selection, setSelection] = useState(null);
  const drag = useRef(null);
  const pointers = useRef(new Map());
  const chartRef = useRef(null);
  const viewRef = useRef({ length: 0, zoom: 1, offset: 1 });
  const entries = useMemo(() => chartEntries(solves, limit, metric, source).filter(entry => entry.status !== 'dnf'), [solves, limit, metric, source]);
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

  return <><StatsSection name="progress" title="Progress" initiallyExpanded={!!request} className="stats-progress" action={
    <><select value={metric} aria-label="Statistic" onChange={event => apply({ ...options, metric: event.target.value })}>
      {Object.entries(metricLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
    </select>
    <button type="button" className="chart-gear" aria-label="Chart settings" aria-haspopup="dialog" onClick={() => setEditing(true)}><HomeIcon name="Gear" /></button></>}>
    {(source !== 'all' || range !== 'follow') && <p className="stats-chart-note">{sources[source]} · {limit === 'all' ? 'All results' : 'Last ' + limit}</p>}
    {!entries.length ? <p className="stats-empty">{solves.length ? 'No results to display in this range.' : 'Complete a solve to see your progress.'}</p> : <>

      <div className="stats-graph"><div className="stats-y-labels"><span>{geometry.max.toFixed(1)}s</span><span>{((geometry.min + geometry.max) / 2).toFixed(1)}s</span><span>{geometry.min.toFixed(1)}s</span></div>
        <svg ref={chartRef} viewBox="-8 -2 616 164" preserveAspectRatio="none" role="slider" tabIndex="0" aria-label={`${metricLabels[metric]} progress. Use arrow keys to select a result.`} aria-valuemin="1" aria-valuemax={visible.length} aria-valuenow={Math.max(1, visible.findIndex(entry => entry.number === selected?.number) + 1)} aria-valuetext={selected ? `Solve ${selected.number}: ${valueLabel(selected)}` : ''} onKeyDown={onKeyDown}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={event => onPointerEnd(event)} onPointerCancel={event => onPointerEnd(event, true)} onLostPointerCapture={event => onPointerEnd(event, true)}>
          {[10, 80, 150].map(y => <line key={y} x1="0" x2="600" y1={y} y2={y} className="stats-grid-line" vectorEffect="non-scaling-stroke" />)}
          <defs><linearGradient id="progressShade" x2="0" y2="1"><stop stopColor="var(--stats-ink)" stopOpacity=".4"/><stop offset="1" stopColor="var(--stats-ink)" stopOpacity=".02"/></linearGradient></defs>
          {style === 'area' && geometry.segments.map((segment, i) => <polygon key={i} fill="url(#progressShade)" points={[segment[0].x+',160',...segment.map(p => p.x+','+p.y),segment.at(-1).x+',160'].join(' ')} />)}
          {style !== 'dots' && geometry.segments.map((segment, i) => <polyline key={i} points={segment.map(point => `${point.x},${point.y}`).join(' ')} className="stats-chart-line" vectorEffect="non-scaling-stroke" />)}
          {geometry.points.filter((point, index) => point.status === 'valid' && (geometry.points.length <= 500 || point.number === selected?.number || index % Math.ceil(geometry.points.length / 300) === 0)).map(point => <circle key={point.number} cx={point.x} cy={point.y} r={2.5} className="stats-chart-point" vectorEffect="non-scaling-stroke" />)}
        </svg></div>
      <div className="stats-x-labels"><span>#{visible[0].number}</span><span>Solves</span><span>#{visible.at(-1).number}</span></div>
      <div className="stats-chart-zoom" role="group" aria-label="Zoom controls"><span>Drag to pan · pinch or scroll to zoom</span><div><button type="button" onClick={() => changeZoom(.5)} disabled={currentZoom <= 1} aria-label="Zoom out">−</button><button type="button" onClick={resetView} disabled={currentZoom <= 1}>Reset</button><button type="button" onClick={() => changeZoom(2)} disabled={currentZoom >= maxZoom} aria-label="Zoom in">+</button></div></div>
      <div className="stats-chart-foot"><span>{selected ? <>#{selected.number} <strong>{valueLabel(selected)}</strong></> : '—'}</span><span>Best in view <strong>{Number.isFinite(best) ? `${best.toFixed(2)}s` : '—'}</strong></span></div>
      {metric !== 'single' && <p className="stats-chart-note">Each average uses the preceding solves, including those outside the selected range.</p>}
      {metric !== 'single' && visible.some(entry => entry.status === 'unavailable') && <p className="stats-chart-note">Some averages need more valid solve data.</p>}
    </>}
  </StatsSection>
    {editing && <ChartOptions options={options} onClose={close} onApply={apply} />}
  </>;
}
