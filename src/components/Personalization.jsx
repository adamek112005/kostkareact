import TileFrame from './TileFrame.jsx';
import RecentColumns from './RecentColumns.jsx';
import { useState } from 'react';
import { DEFAULT_PROFILE, applyThemePreset } from '../domain/personalization.js';
import { THEMES, THEME_GROUPS, NEON_VARIANTS, themePreview, themeDesign } from '../domain/themes.js';
import SolveStageChart from './SolveStageChart.jsx';

import { HOME_ELEMENTS, canHide, setVisibility, EXAMPLE_CHART as sampleChart, EXAMPLE_VALUES as sampleValues, metricFor, tileLabel, tileContent, elementProps, tileKey } from '../domain/homeLayout.js';
const colorNames = { cross: 'Cross', f2l: 'F2L', oll: 'OLL', pll: 'PLL' };
const fonts = [['system', 'System'], ['sans', 'Arial'], ['serif', 'Georgia'], ['mono', 'Monospace'], ['verdana', 'Verdana'], ['trebuchet', 'Trebuchet MS']];
const sections = [['appearance', 'Theme'], ['text', 'Text'], ['chart', 'Pie chart'], ['tiles', 'Tiles'], ['controls', 'Colors']];

function Range({ label, value, min, max, onChange, unit = '%', display = value }) {
  return <label className="personal-range"><span>{label} <strong>{display}{unit}</strong></span><input type="range" min={min} max={max} value={value} onChange={event => onChange(Number(event.target.value))} /></label>;
}
function Color({ label, value, fallback, onChange, optional = false }) {
  return <div className="personal-color"><label><span>{label}<small>{value || 'Theme default'}</small></span><input type="color" value={value || fallback} onChange={event => onChange(event.target.value)} /></label>{optional && <button type="button" disabled={!value} onClick={() => onChange(null)}>Use default</button>}</div>;
}
function FontSelect({ label, value, onChange }) {
  return <label className="personal-field">{label}<select value={value} onChange={event => onChange(event.target.value)}>{fonts.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>;
}
function Check({ label, checked, onChange }) {
  return <label className="personal-check"><input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} /> {label}</label>;
}
function ThemePicker({ profile: p, onChange, onRestore }) {
  const selected = THEMES[p.theme];
  const modeDescription = selected.dark === null ? p.darkMode ? 'On' : 'Off' : `Always ${p.darkMode ? 'on' : 'off'} for ${selected.label}`;
  return <section><h3>Choose a theme</h3>
    <p className="personal-hint">Choose a theme, then adjust it to your liking.</p>
    {THEME_GROUPS.map(group => <div key={group.label} className="personal-theme-group"><h4>{group.label}</h4><div className="personal-theme-grid">{group.items.map(key => {
      const colors = themePreview(key, p.darkMode, p.neonVariant);
      const accent = key === 'neon' ? NEON_VARIANTS[p.neonVariant] : THEMES[key].accent || colors[1];
      return <button key={key} type="button" className="personal-theme-choice" aria-pressed={p.theme === key} onClick={() => onChange('theme', key)}><span className="personal-theme-swatch" style={{ background: colors[0], color: colors[1], borderColor: colors[2] }}><span>Aa</span><span className="personal-theme-colors" aria-hidden="true"><i style={{ background: accent }} /><i style={{ background: colors[2] }} /><i style={{ background: colors[1] }} /></span></span><span>{THEMES[key].label}</span></button>;
    })}</div>{group.label === 'Futuristic' && p.theme === 'neon' && <div className="personal-neon"><h4>Neon accent</h4><div role="group" aria-label="Neon accent" className="personal-neon-options">{Object.entries(NEON_VARIANTS).map(([key, color]) => <button key={key} type="button" aria-pressed={p.neonVariant === key} onClick={() => onChange('neonVariant', key)}><span style={{ background: color }} />{key[0].toUpperCase() + key.slice(1)}</button>)}</div></div>}</div>)}
    {p.theme === 'custom' && <Color label="Theme color" value={p.customColor} fallback="#2563eb" onChange={value => onChange('customColor', value)} />}
    <label className="personal-dark-switch"><span>Dark mode <small>{modeDescription}</small></span><input type="checkbox" role="switch" checked={p.darkMode} disabled={selected.dark !== null} onChange={event => onChange('darkMode', event.target.checked)} /></label>
    <button className="personal-restore-theme" type="button" onClick={onRestore}>Restore theme defaults</button>
  </section>;
}
function Preview({ profile }) {
  const tiles = profile.tiles.order.filter(kind => profile.tiles.visible.includes(kind));
  return <div className="personal-preview" aria-label="Live preview">
    <strong className="personal-preview-title">Live preview</strong>
    <div className="personal-preview-body">
      <div className="personal-preview-clock"><span>Example solve</span><span className="personal-preview-time" {...elementProps(profile, "timer")}>11.90</span></div>
      {!profile.home.items.chart?.hidden && <SolveStageChart homeProps={elementProps(profile, 'chart')} chartData={sampleChart} onOpen={() => {}} />}
      <div className="personal-preview-tiles">{tiles.slice(0, 4).map(kind => <div key={kind} className="solve-overview-tile" {...elementProps(profile, tileKey(kind), { '--individual-tile-bg': profile.tiles.colors[kind] })}><TileFrame shape={profile.home.items[tileKey(kind)]?.tileShape} radius={profile.home.items[tileKey(kind)]?.radius} />{tileContent(profile,kind).name && <span>{tileLabel(profile,kind)}</span>}{tileContent(profile,kind).value && <strong>{sampleValues[metricFor(profile.tiles, kind)]}</strong>}</div>)}</div>
    </div>
  </div>;
}

export default function Personalization({ model, onClose, onEditHome }) {
  const { draft: p, hasChanges, needsSync, isAccount, update, reset, save, saving, message, hasBackground, backgroundLoading, backgroundAvailable, backgroundError, chooseBackground, clearBackground } = model;
  const [section, setSection] = useState('appearance');
  const [showPreview, setShowPreview] = useState(true);
  const palette = themePreview(p.theme, p.darkMode, p.neonVariant);
  const field = (key, value) => update(current => key === 'theme' ? applyThemePreset(current, value) : ({ ...current, [key]: value }));
  const nested = (name, key, value) => update(current => ({ ...current, [name]: { ...current[name], [key]: value } }));
  const chart = (key, value) => nested('chart', key, value);
  const tile = (key, value) => nested('tiles', key, value);
  const timer = (key, value) => nested('timer', key, value);
  const moveTile = (index, direction) => {
    const order = [...p.tiles.order], next = index + direction;
    if (next < 0 || next >= order.length) return;
    [order[index], order[next]] = [order[next], order[index]];
    tile('order', order);
  };
  const resetSection = () => { update(current => {
    if (section === 'appearance') return applyThemePreset(current, current.theme);
    if (section === 'text') { const design = themeDesign(current.theme); return { ...current, font: design.font, fontSize: design.fontSize, fontWeight: design.fontWeight, letterSpacing: design.letterSpacing, textColor: null, subtleColor: null, timer: { ...DEFAULT_PROFILE.timer, font: design.timerFont, size: design.timerSize } }; }
    if (section === 'chart') return { ...current, chart: { ...DEFAULT_PROFILE.chart, colors: themeDesign(current.theme).chartColors } };
    if (section === 'tiles') {
      const items = {};
      for (const [id,style] of Object.entries(current.home.items)) {
        if (id.startsWith('tile-') || id === 'recentGroup' || id === 'result') continue;
        const { hidden, ...appearance } = style;
        items[id] = appearance;
      }
      const positions = Object.fromEntries(Object.entries(current.home.positions)
        .filter(([id]) => !id.startsWith('tile-') && id !== 'recentGroup'));
      return { ...current, tiles: DEFAULT_PROFILE.tiles, home: { ...current.home, positions, items } };
    }
    return { ...current, backgroundColor: null, surfaceColor: null, buttonColor: null, buttonTextColor: null, borderColor: null, accentColor: null, onAccentColor: null, radius: DEFAULT_PROFILE.radius, backgroundMode: 'theme', lastBackgroundMode: 'theme', backgroundOverlay: themeDesign(current.theme).backgroundOverlay };
  }); };
  return <div className="personalization">
    <div className="personal-preview-sticky"><div className="personal-preview-bar"><span>{hasChanges ? 'Unsaved changes' : needsSync ? isAccount ? 'Waiting to sync' : 'Save failed' : 'All changes saved'}</span><button type="button" onClick={() => setShowPreview(value => !value)}>{showPreview ? 'Hide preview' : 'Show preview'}</button></div>{showPreview && <Preview profile={p} />}</div>
    <button className="home-edit-button" type="button" disabled={saving} onClick={onEditHome} aria-label="Edit home screen">
      <svg className="home-edit-symbol" aria-hidden="true" viewBox="0 0 24 24">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <path d="M14 9V4.5A1.5 1.5 0 0 1 15.5 3h4A1.5 1.5 0 0 1 21 4.5V6M9 14H4.5A1.5 1.5 0 0 0 3 15.5v4A1.5 1.5 0 0 0 4.5 21H7" />
        <path d="m11 21 1-4 7.2-7.2a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L15 20zM17.5 11.5l3 3" />
      </svg>
      <span>Edit home screen<small>Move and style items</small></span>
      <svg className="home-edit-arrow" aria-hidden="true" viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7" /></svg>
    </button>
    <nav className="personal-sections" aria-label="Personalization sections">{sections.map(([key, name]) => <button key={key} type="button" aria-pressed={section === key} onClick={() => setSection(key)}>{name}</button>)}</nav>
    <fieldset className="personal-fields" disabled={saving}>
      {section === 'appearance' && <ThemePicker profile={p} onChange={field} onRestore={() => update(current => applyThemePreset(current, current.theme))} />}
      {section === 'text' && <section><h3>Text & timer</h3><p className="personal-hint">The timer can use its own font, size and color.</p><FontSelect label="App font" value={p.font} onChange={value => field('font', value)} /><Range label="App text size" value={p.fontSize} min={85} max={125} onChange={value => field('fontSize', value)} /><label className="personal-field">Text weight<select value={p.fontWeight} onChange={event => field('fontWeight', Number(event.target.value))}><option value={400}>Regular</option><option value={500}>Medium</option><option value={600}>Semibold</option><option value={700}>Bold</option></select></label><Range label="Letter spacing" value={p.letterSpacing} min={-2} max={10} display={(p.letterSpacing / 10).toFixed(1)} unit="px" onChange={value => field('letterSpacing', value)} /><Color label="App text color" value={p.textColor} fallback={palette[1]} optional onChange={value => field('textColor', value)} /><hr /><FontSelect label="Timer font" value={p.timer.font} onChange={value => timer('font', value)} /><Range label="Timer size" value={p.timer.size} min={70} max={130} onChange={value => timer('size', value)} /><Color label="Timer color" value={p.timer.color} fallback={p.textColor || palette[1]} optional onChange={value => timer('color', value)} /></section>}
      {section === 'chart' && <section><h3>Pie chart</h3><p className="personal-hint">Stage colors are shared with Solve Breakdown. F2L pair recognition is approximate.</p><Range label="Chart size" value={p.chart.size} min={70} max={140} onChange={value => chart('size', value)} /><Range label="Label size" value={p.chart.labelSize} min={70} max={130} onChange={value => chart('labelSize', value)} /><label className="personal-field">Label font<select value={p.chart.labelFont} onChange={event => chart('labelFont', event.target.value)}><option value="system">System</option><option value="mono">Monospace</option></select></label><Check label="Show stage times" checked={p.chart.showLabels} onChange={value => chart('showLabels', value)} /><Check label="Show percentages below times" checked={p.chart.showPercent} onChange={value => chart('showPercent', value)} /><Color label="Label color" value={p.chart.labelColor} fallback="#101827" onChange={value => chart('labelColor', value)} /><Color label="Label outline" value={p.chart.outlineColor} fallback="#ffffff" onChange={value => chart('outlineColor', value)} /><Range label="Label outline width" value={p.chart.outlineWidth} display={(p.chart.outlineWidth / 10).toFixed(1)} min={0} max={30} unit="px" onChange={value => chart('outlineWidth', value)} /><h4>Stage colors</h4>{Object.entries(colorNames).map(([key, name]) => <Color key={key} label={name} value={p.chart.colors[key]} fallback={DEFAULT_PROFILE.chart.colors[key]} onChange={value => chart('colors', { ...p.chart.colors, [key]: value })} />)}</section>}
      {section === 'tiles' && <section><h3>Tiles</h3><p className="personal-hint">Use Edit home screen to add tiles or change their data.</p><Range label="Tile size" value={p.tiles.size} min={75} max={135} onChange={value => tile('size', value)} /><Color label="All tile backgrounds" value={p.tiles.color} fallback={palette[2]} optional onChange={value => tile('color', value)} /><Color label="Summary tile text" value={p.tiles.textColor} fallback={p.textColor || palette[1]} optional onChange={value => tile('textColor', value)} /><Check label="Show summary names" checked={p.tiles.showName} onChange={value => tile('showName', value)} /><Check label="Show summary values" checked={p.tiles.showValue} onChange={value => tile('showValue', value)} />
        <details className="home-visibility">
          <summary>Home screen visibility</summary>
          {Object.entries(HOME_ELEMENTS).filter(([id]) => canHide(id)).map(([id,label]) =>
            <Check key={id} label={label} checked={!p.home.items[id]?.hidden}
              onChange={visible => update(current => setVisibility(current,id,visible))} />)}
          <small>Important alerts always stay visible.</small>
        </details>
        <RecentColumns tiles={p.tiles} update={tile} /><h4>Order, visibility and individual colors</h4>{p.tiles.order.map((id, index) => <div className="personal-tile-row" key={id}><label><input type="checkbox" checked={p.tiles.visible.includes(id)} onChange={event => tile('visible', event.target.checked ? [...p.tiles.visible, id] : p.tiles.visible.filter(value => value !== id))} /> {metricFor(p.tiles, id)}</label><div><input aria-label={`${id} background color`} type="color" value={p.tiles.colors[id] || p.tiles.color || palette[2]} onChange={event => tile('colors', { ...p.tiles.colors, [id]: event.target.value })} /><button type="button" aria-label={`Reset ${id} color`} disabled={!p.tiles.colors[id]} onClick={() => tile('colors', { ...p.tiles.colors, [id]: null })}>↺</button><button type="button" onClick={() => moveTile(index, -1)} disabled={index === 0} aria-label={`Move ${id} earlier`}>↑</button><button type="button" onClick={() => moveTile(index, 1)} disabled={index === p.tiles.order.length - 1} aria-label={`Move ${id} later`}>↓</button></div></div>)}</section>}
      {section === 'controls' && <section><h3>Buttons & colors</h3><p className="personal-hint">Choose contrasting colors so text and controls stay readable.</p><Color label="Background" value={p.backgroundColor} fallback={palette[0]} optional onChange={value => field('backgroundColor', value)} /><Check label="Show background image" checked={p.backgroundMode !== 'none'} onChange={value => update(current => ({ ...current, backgroundMode: value ? (current.lastBackgroundMode === 'custom' && !hasBackground ? 'theme' : current.lastBackgroundMode) : 'none', lastBackgroundMode: value || current.backgroundMode === 'none' ? current.lastBackgroundMode : current.backgroundMode }))} /><label className="personal-field">Background style<select value={p.backgroundMode} onChange={event => update(current => ({ ...current, backgroundMode: event.target.value, lastBackgroundMode: event.target.value === 'none' ? current.lastBackgroundMode : event.target.value }))}><option value="theme">Theme background{themeDesign(p.theme).image ? ' (photo)' : ''}</option><option value="custom" disabled={!hasBackground}>My image</option><option value="none">Solid color</option></select></label><Range label={p.darkMode ? 'Darken background' : 'Lighten background'} value={p.backgroundOverlay} min={0} max={95} onChange={value => field('backgroundOverlay', value)} /><div className="personal-background"><label>My background image <input type="file" accept="image/*" disabled={backgroundLoading || !backgroundAvailable} onChange={event => { const file = event.target.files?.[0]; if (file) chooseBackground(file); event.target.value = ''; }} /></label><button type="button" disabled={backgroundLoading || !hasBackground} onClick={clearBackground}>Remove image</button></div><p className="personal-hint">Choose an image supported by your browser, up to 25 MB. Your image stays on this device. Uncheck the background to hide it without deleting it.</p>{!backgroundAvailable && <p className="personal-hint" role="status">Image storage is unavailable on this device.</p>}{backgroundError && <p className="cube-picker-error" role="alert">{backgroundError}</p>}<Color label="Button background" value={p.buttonColor} fallback={palette[2]} optional onChange={value => field('buttonColor', value)} /><Color label="Button text" value={p.buttonTextColor} fallback={p.textColor || palette[1]} optional onChange={value => field('buttonTextColor', value)} /><Color label="Border color" value={p.borderColor} fallback={THEMES[p.theme].border || (p.darkMode ? '#334155' : '#cbd5e1')} optional onChange={value => field('borderColor', value)} /><Color label="Accent color" value={p.accentColor} fallback={(p.theme === 'neon' ? NEON_VARIANTS[p.neonVariant] : THEMES[p.theme].accent) || (p.darkMode ? '#60a5fa' : '#2563eb')} optional onChange={value => field('accentColor', value)} /><Range label="Corner radius" value={p.radius} min={0} max={24} unit="px" onChange={value => field('radius', value)} /></section>}
      {section === 'text' && <Color label="Secondary text color" value={p.subtleColor} fallback={THEMES[p.theme].subtle || (p.darkMode ? '#aab8cf' : '#64748b')} optional onChange={value => field('subtleColor', value)} />}
      {section === 'controls' && <><Color label="Card and dialog color" value={p.surfaceColor} fallback={palette[2]} optional onChange={value => field('surfaceColor', value)} /><Color label="Text on accent" value={p.onAccentColor} fallback={THEMES[p.theme].onAccent || (p.darkMode ? '#090d16' : '#ffffff')} optional onChange={value => field('onAccentColor', value)} /></>}
      {section !== 'appearance' && <button type="button" className="personal-reset-section" disabled={section === 'controls' && backgroundLoading} onClick={resetSection}>Reset this section</button>}
    </fieldset>
    {message && <p role="status" className="personal-hint">{message}</p>}
    <button className="personal-reset-all" type="button" disabled={saving || backgroundLoading} onClick={reset}>Reset all</button>
    <div className="csv-actions personal-actions"><button type="button" disabled={saving} onClick={onClose}>Cancel</button><button type="button" disabled={saving || backgroundLoading || (!hasChanges && !needsSync)} onClick={() => void save()}>{saving ? 'Saving…' : needsSync && !hasChanges ? isAccount ? 'Retry sync' : 'Retry save' : 'Save changes'}</button></div>
  </div>;
}
