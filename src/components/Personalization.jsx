import SolveStageChart from './SolveStageChart.jsx';

const sampleChart = { crossColor: 'white', stages: [1400, 5100, 2200, 3200], stageDetails: [] };
const colorNames = { cross: 'Cross', f2l: 'F2L', oll: 'OLL', pll: 'PLL' };

function Range({ label, value, min, max, onChange, unit = '%' }) {
  return <label className="personal-range"><span>{label}: {value}{unit}</span><input type="range" min={min} max={max} value={value} onChange={event => onChange(Number(event.target.value))} /></label>;
}
function Color({ label, value, fallback, onChange, optional = false }) {
  return <div className="personal-color"><label>{label} <input type="color" value={value || fallback} onChange={event => onChange(event.target.value)} /></label>{optional && <button type="button" disabled={!value} onClick={() => onChange(null)}>Use theme</button>}</div>;
}

export default function Personalization({ model, onClose }) {
  const { draft: p, update, reset, save, saving, message } = model;
  const field = (key, value) => update(current => ({ ...current, [key]: value }));
  const chart = (key, value) => update(current => ({ ...current, chart: { ...current.chart, [key]: value } }));
  const tile = (key, value) => update(current => ({ ...current, tiles: { ...current.tiles, [key]: value } }));
  const moveTile = (index, direction) => {
    const order = [...p.tiles.order], next = index + direction;
    if (next < 0 || next >= order.length) return;
    [order[index], order[next]] = [order[next], order[index]];
    tile('order', order);
  };
  return <div className="personalization">
    <div className="personal-preview" aria-label="Live preview"><div><strong>Live preview</strong><p>Example solve · 11.90s</p><button type="button">Button</button><div className="personal-preview-tile" style={{ background: 'var(--personal-tile-bg, var(--surface))' }}>Best <strong>8.34</strong></div></div><SolveStageChart chartData={sampleChart} onOpen={() => {}} /></div>
    <p className="personal-hint">Changes are previewed immediately. Save to keep them, or close settings to discard them.</p>
    <details open><summary>Text and theme</summary>
      <label className="personal-field">Theme <select value={p.theme} onChange={event => field('theme', event.target.value)}><option value="dark">Dark</option><option value="light">Light</option><option value="blue">Blue</option><option value="purple">Purple</option><option value="green">Green</option><option value="custom">Custom</option></select></label>
      {p.theme === 'custom' && <Color label="Theme color" value={p.customColor} fallback="#2563eb" onChange={value => field('customColor', value)} />}
      <label className="personal-field">Font <select value={p.font} onChange={event => field('font', event.target.value)}><option value="system">System</option><option value="sans">Arial</option><option value="serif">Georgia</option><option value="mono">Monospace</option></select></label>
      <Range label="Text size" value={p.fontSize} min={85} max={125} onChange={value => field('fontSize', value)} />
      <Color label="Text color" value={p.textColor} fallback={p.theme === 'dark' ? '#f1f5f9' : '#0f172a'} optional onChange={value => field('textColor', value)} />
    </details>
    <details><summary>Pie chart</summary>
      <Range label="Chart size" value={p.chart.size} min={70} max={140} onChange={value => chart('size', value)} />
      <Range label="Label size" value={p.chart.labelSize} min={70} max={130} onChange={value => chart('labelSize', value)} />
      <label className="personal-check"><input type="checkbox" checked={p.chart.showLabels} onChange={event => chart('showLabels', event.target.checked)} /> Show chart labels</label>
      <Color label="Label color" value={p.chart.labelColor} fallback="#101827" onChange={value => chart('labelColor', value)} />
      <Color label="Label outline" value={p.chart.outlineColor} fallback="#ffffff" onChange={value => chart('outlineColor', value)} />
      {Object.entries(colorNames).map(([key, name]) => <Color key={key} label={name} value={p.chart.colors[key]} fallback="#ffffff" onChange={value => chart('colors', { ...p.chart.colors, [key]: value })} />)}
      <p className="personal-hint">Stage colors also apply to Solve Breakdown. F2L pair recognition is approximate.</p>
    </details>
    <details><summary>Tiles</summary>
      <Range label="Tile size" value={p.tiles.size} min={75} max={135} onChange={value => tile('size', value)} />
      <Color label="Tile color" value={p.tiles.color} fallback="#131b2e" optional onChange={value => tile('color', value)} />
      <label className="personal-check"><input type="checkbox" checked={p.tiles.showName} onChange={event => tile('showName', event.target.checked)} /> Show summary names</label>
      <label className="personal-check"><input type="checkbox" checked={p.tiles.showValue} onChange={event => tile('showValue', event.target.checked)} /> Show summary values</label>
      <label className="personal-check"><input type="checkbox" checked={p.tiles.showMoves} onChange={event => tile('showMoves', event.target.checked)} /> Show moves in recent solves</label>
      <label className="personal-check"><input type="checkbox" checked={p.tiles.showTps} onChange={event => tile('showTps', event.target.checked)} /> Show TPS in recent solves</label>
      <p className="personal-hint">Summary tile order and visibility</p>
      {p.tiles.order.map((id, index) => <div className="personal-tile-row" key={id}><label><input type="checkbox" checked={p.tiles.visible.includes(id)} onChange={event => tile('visible', event.target.checked ? [...p.tiles.visible, id] : p.tiles.visible.filter(value => value !== id))} /> {id}</label><div><button type="button" onClick={() => moveTile(index, -1)} disabled={index === 0} aria-label={`Move ${id} earlier`}>↑</button><button type="button" onClick={() => moveTile(index, 1)} disabled={index === p.tiles.order.length - 1} aria-label={`Move ${id} later`}>↓</button></div></div>)}
    </details>
    <details><summary>Background and buttons</summary>
      <Color label="Background" value={p.backgroundColor} fallback={p.theme === 'dark' ? '#090d16' : '#f8fafc'} optional onChange={value => field('backgroundColor', value)} />
      <Color label="Button color" value={p.buttonColor} fallback="#131b2e" optional onChange={value => field('buttonColor', value)} />
      <Color label="Border color" value={p.borderColor} fallback="#334155" optional onChange={value => field('borderColor', value)} />
      <Color label="Accent color" value={p.accentColor} fallback="#60a5fa" optional onChange={value => field('accentColor', value)} />
      <Range label="Corner radius" value={p.radius} min={0} max={24} unit="px" onChange={value => field('radius', value)} />
      <p className="personal-hint">Choose contrasting colors so text and controls remain readable.</p>
    </details>
    {message && <p role="status" className="personal-hint">{message}</p>}
    <div className="csv-actions personal-actions"><button type="button" disabled={saving} onClick={reset}>Reset to default</button><button type="button" disabled={saving} onClick={onClose}>Cancel</button><button type="button" disabled={saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save'}</button></div>
  </div>;
}
