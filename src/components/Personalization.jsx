import TileFrame from './TileFrame.jsx';
import BottomNavigation from './BottomNavigation.jsx';

import { useEffect, useRef, useState } from 'react';
import { DEFAULT_PROFILE, applyThemePreset, statisticsAppearance } from '../domain/personalization.js';
import { THEMES, THEME_GROUPS, NEON_VARIANTS, themePreview, themeDesign } from '../domain/themes.js';
import SolveStageChart from './SolveStageChart.jsx';

import { EXAMPLE_CHART as sampleChart, EXAMPLE_VALUES as sampleValues, metricFor, tileLabel, tileContent, elementProps, tileKey } from '../domain/homeLayout.js';
const colorNames = { cross: 'Cross', f2l: 'F2L', oll: 'OLL', pll: 'PLL' };
const fonts = [['system', 'System'], ['sans', 'Arial'], ['serif', 'Georgia'], ['mono', 'Monospace'], ['verdana', 'Verdana'], ['trebuchet', 'Trebuchet MS']];
const sections = [['appearance', 'Theme'], ['text', 'Text'], ['background', 'Background'], ['controls', 'Colors']];

function Range({ label, value, min, max, onChange, unit = '%', display = value }) {
  return <label className="personal-range"><span>{label} <strong>{display}{unit}</strong></span><input type="range" style={{ '--progress': `${100 * (value - min) / (max - min)}%` }} min={min} max={max} value={value} onChange={event => onChange(Number(event.target.value))} /></label>;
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
function MiniBars() {
  return <span className="theme-bars" aria-hidden="true">
    {[22, 56, 100, 82, 43, 16].map(height => <i key={height} style={{height: height + '%'}} />)}
  </span>;
}

function StatisticsPreview({ profile }) {
  return <div className="stats-palette theme-stats-preview" {...statisticsAppearance(profile)} aria-label="Statistics preview">
    <strong>Live preview</strong>
    <div>
      <span>Time distribution<b>12.89s</b></span>
      <MiniBars />
    </div>
    <div>
      <span>Turning<b>4.90 TPS</b></span>
      <svg viewBox="0 0 110 36" aria-hidden="true"><path d="M2 30 Q12 18 21 22 T40 17 T59 15 T78 13 T93 10 L108 3" /></svg>
    </div>
  </div>;
}

function ThemePicker({ profile: p, onChange, onRestore, stats, onTarget }) {
  const linked = stats && p.statsTheme === 'inherit';
  const theme = stats ? p.statsTheme : p.theme;
  const selected = THEMES[linked ? p.theme : theme];
  const dark = selected.dark ?? (stats ? p.statsDark : p.darkMode);
  const neon = stats ? p.statsNeon : p.neonVariant;
  const choose = id => onChange(stats ? 'statsTheme' : 'theme', id);
  return <section>
    <div className="theme-target" role="group" aria-label="Choose screen">
      {[false,true].map(isStats => <button key={String(isStats)} type="button" aria-pressed={stats === isStats} onClick={() => onTarget(isStats)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">{isStats
          ? <path d="M5 19v-5m7 5V9m7 10V4" strokeWidth="3.5"/>
          : <path d="m3 10 9-7 9 7v10H15v-7H9v7H3Z"/>}</svg>
        <span>{isStats ? 'Statistics' : 'Home'}<small>{isStats ? THEMES[p.statsTheme]?.label || 'Same as home' : THEMES[p.theme].label}</small></span>
      </button>)}
    </div>
    {stats && <button className="theme-link-home" type="button" aria-pressed={linked} onClick={() => choose('inherit')}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 14 4-4m-6 2-2 2a4 4 0 0 0 6 6l3-3m1-5 2-2a4 4 0 0 0-6-6L9 7"/></svg>
      Same as home
      <span aria-hidden="true">{linked ? '✓' : ''}</span>
    </button>}
    {THEME_GROUPS.map(group => <div key={group.label} className="personal-theme-group">
      <h4>{group.label}</h4>
      <div className="personal-theme-grid">{group.items.map(key => {
        const colors = themePreview(key, stats ? p.statsDark : p.darkMode, neon);
        const accent = key === 'neon' ? NEON_VARIANTS[neon] : key === 'custom' ? (stats ? p.statsColor : p.customColor) : THEMES[key].accent || colors[1];
        return <button key={key} type="button" className="personal-theme-choice" aria-pressed={theme === key} onClick={() => choose(key)}>
          <span className="personal-theme-swatch" style={{ background: colors[0], color: colors[1], borderColor: colors[2], '--swatch-accent':accent }}>
            {stats ? <MiniBars /> : <><span>Aa</span><span className="personal-theme-colors" aria-hidden="true"><i style={{ background: accent }} /><i style={{ background: colors[2] }} /><i style={{ background: colors[1] }} /></span></>}
          </span>
          <span>{THEMES[key].label}</span>
        </button>;
      })}</div>
      {group.label === 'Futuristic' && theme === 'neon' && <div className="personal-neon"><h4>Neon accent</h4>
        <div role="group" aria-label="Neon accent" className="personal-neon-options">
          {Object.entries(NEON_VARIANTS).map(([key, color]) => <button key={key} type="button" aria-pressed={neon === key} onClick={() => onChange(stats ? 'statsNeon' : 'neonVariant', key)}>
            <span style={{ background: color }} />{key[0].toUpperCase() + key.slice(1)}
          </button>)}
        </div>
      </div>}
    </div>)}
    {theme === 'custom' && <Color label="Theme color" value={stats ? p.statsColor : p.customColor} fallback="#2563eb" onChange={value => onChange(stats ? 'statsColor' : 'customColor', value)} />}
    {!linked && <label className="personal-dark-switch"><span>Dark mode <small>{selected.dark === null ? dark ? 'On' : 'Off' : `Always ${dark ? 'on' : 'off'} for ${selected.label}`}</small></span>
      <input type="checkbox" role="switch" checked={dark} disabled={selected.dark !== null} onChange={event => onChange(stats ? 'statsDark' : 'darkMode', event.target.checked)} />
    </label>}
    {!stats && <button className="personal-restore-theme" type="button" onClick={onRestore}>Restore theme defaults</button>}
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
  const previewRef = useRef(null);
  useEffect(() => {
    const preview = previewRef.current;
    const modal = preview?.closest('.settings-modal');
    if (!modal) return;
    function compact() {
      if (modal.scrollTop > 110) preview.dataset.compact = 'true';
      else if (modal.scrollTop < 20) delete preview.dataset.compact;
    }
    modal.addEventListener('scroll', compact, { passive: true });
    return () => modal.removeEventListener('scroll', compact);
  }, []);
  const [showPreview, setShowPreview] = useState(true);
  const [stats, setStats] = useState(false);
  const previewStats = stats && section === 'appearance';
  const palette = themePreview(p.theme, p.darkMode, p.neonVariant);
  const field = (key, value) => update(current => key === 'theme' ? applyThemePreset(current, value) : ({ ...current, [key]: value }));
  const chartColors = colors => update(current => ({ ...current, chart: { ...current.chart, colors } }));

  const resetSection = () => { update(current => {
    if (section === 'text') { const design = themeDesign(current.theme); return { ...current, font: design.font, fontSize: design.fontSize, fontWeight: design.fontWeight, letterSpacing: design.letterSpacing, textColor: null, subtleColor: null }; }
    if (section === 'background') return { ...current, backgroundColor: null, improveReadability: true, backgroundMode: 'theme', lastBackgroundMode: 'theme', backgroundOverlay: themeDesign(current.theme).backgroundOverlay };

    return { ...current, surfaceColor: null, buttonColor: null, buttonTextColor: null, borderColor: null, accentColor: null, onAccentColor: null, radius: DEFAULT_PROFILE.radius, chart: { ...current.chart, colors: themeDesign(current.theme).chartColors } };
  }); };
  return <div className="personalization">
    <div ref={previewRef} className="personal-preview-sticky">
      <div className="personal-preview-bar">
        <span>{(previewStats && THEMES[p.statsTheme] || THEMES[p.theme]).label} · {hasChanges ? 'Unsaved changes' : needsSync ? isAccount ? 'Waiting to sync' : 'Save failed' : 'All changes saved'}</span>
        <button type="button" onClick={() => setShowPreview(value => !value)}>{showPreview ? 'Hide preview' : 'Show preview'}</button>
      </div>
      {showPreview && (previewStats ? <StatisticsPreview profile={p} /> : <Preview profile={p} />)}
    </div>
    <button className="home-edit-button" type="button" disabled={saving} onClick={onEditHome} aria-label="Edit home screen">
      <svg className="home-edit-symbol" aria-hidden="true" viewBox="0 0 24 24">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <path d="M14 9V4.5A1.5 1.5 0 0 1 15.5 3h4A1.5 1.5 0 0 1 21 4.5V6M9 14H4.5A1.5 1.5 0 0 0 3 15.5v4A1.5 1.5 0 0 0 4.5 21H7" />
        <path d="m11 21 1-4 7.2-7.2a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L15 20zM17.5 11.5l3 3" />
      </svg>
      <span>Edit home screen<small>Timer, tiles, pie chart & recent solves</small></span>
      <svg className="home-edit-arrow" aria-hidden="true" viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7" /></svg>
    </button>
    <details className="nav-size-settings">
      <summary>Bottom navigation <span>{p.navTimerSize} dp</span></summary>
      <div className="nav-size-preview" inert aria-hidden="true">
        <BottomNavigation size={p.navTimerSize} />
      </div>
      <Range label="Timer button size" value={p.navTimerSize} min={44} max={76} unit=" dp"
        onChange={size => field('navTimerSize', size)} />
      <div className="nav-size-presets">
        {[44,52,56,64,76].map(size => <button key={size} type="button" aria-pressed={p.navTimerSize === size}
          onClick={() => field('navTimerSize',size)}>{size}</button>)}
      </div>
    </details>
    <h3 className="personal-scope">General appearance</h3>
    <nav className="personal-sections" aria-label="Personalization sections">{sections.map(([key, name]) => <button key={key} type="button" aria-pressed={section === key} onClick={() => setSection(key)}>{name}</button>)}</nav>
    <fieldset className="personal-fields" disabled={saving}>
      {section === 'appearance' && <ThemePicker profile={p} stats={stats} onTarget={setStats} onChange={field} onRestore={() => update(current => applyThemePreset(current, current.theme))} />}
      {section === 'text' && <section><h3>Typography</h3><p className="personal-hint">Set the default text style across Cubert.</p><FontSelect label="App font" value={p.font} onChange={value => field('font', value)} /><Range label="App text size" value={p.fontSize} min={85} max={125} onChange={value => field('fontSize', value)} /><label className="personal-field">Text weight<select value={p.fontWeight} onChange={event => field('fontWeight', Number(event.target.value))}><option value={400}>Regular</option><option value={500}>Medium</option><option value={600}>Semibold</option><option value={700}>Bold</option></select></label><Range label="Letter spacing" value={p.letterSpacing} min={-2} max={10} display={(p.letterSpacing / 10).toFixed(1)} unit="px" onChange={value => field('letterSpacing', value)} /><Color label="App text color" value={p.textColor} fallback={palette[1]} optional onChange={value => field('textColor', value)} /></section>}
      {section === 'controls' && <section><h3>Stage colors</h3><p className="personal-hint">Shared by the pie chart and Solve Breakdown.</p>{Object.entries(colorNames).map(([key, name]) => <Color key={key} label={name} value={p.chart.colors[key]} fallback={DEFAULT_PROFILE.chart.colors[key]} onChange={value => chartColors({ ...p.chart.colors, [key]: value })} />)}</section>}

      {section === 'background' && <section><h3>Background</h3><Color label="Background" value={p.backgroundColor} fallback={palette[0]} optional onChange={value => field('backgroundColor', value)} /><Check label="Show background image" checked={p.backgroundMode !== 'none'} onChange={value => update(current => ({ ...current, backgroundMode: value ? (current.lastBackgroundMode === 'custom' && !hasBackground ? 'theme' : current.lastBackgroundMode) : 'none', lastBackgroundMode: value || current.backgroundMode === 'none' ? current.lastBackgroundMode : current.backgroundMode }))} /><label className="personal-field">Background style<select value={p.backgroundMode} onChange={event => update(current => ({ ...current, backgroundMode: event.target.value, lastBackgroundMode: event.target.value === 'none' ? current.lastBackgroundMode : event.target.value }))}><option value="theme">Theme background{themeDesign(p.theme).image ? ' (photo)' : ''}</option><option value="custom" disabled={!hasBackground}>My image</option><option value="none">Solid color</option></select></label><Range label={p.darkMode ? 'Darken background' : 'Lighten background'} value={p.backgroundOverlay} min={0} max={95} onChange={value => field('backgroundOverlay', value)} /><Check label="Improve text readability" checked={p.improveReadability} onChange={v => field('improveReadability',v)} /><div className="personal-background"><label>My background image <input type="file" accept="image/*" disabled={backgroundLoading || !backgroundAvailable} onChange={event => { const file = event.target.files?.[0]; if (file) chooseBackground(file); event.target.value = ''; }} /></label><button type="button" disabled={backgroundLoading || !hasBackground} onClick={clearBackground}>Remove image</button></div><p className="personal-hint">Choose an image supported by your browser, up to 25 MB. Your image stays on this device. Uncheck the background to hide it without deleting it.</p>{!backgroundAvailable && <p className="personal-hint" role="status">Image storage is unavailable on this device.</p>}{backgroundError && <p className="cube-picker-error" role="alert">{backgroundError}</p>}</section>}
      {section === 'controls' && <section><h3>Buttons & surfaces</h3><p className="personal-hint">Choose contrasting colors so text and controls stay readable.</p><Color label="Button background" value={p.buttonColor} fallback={palette[2]} optional onChange={value => field('buttonColor', value)} /><Color label="Button text" value={p.buttonTextColor} fallback={p.textColor || palette[1]} optional onChange={value => field('buttonTextColor', value)} /><Color label="Border color" value={p.borderColor} fallback={THEMES[p.theme].border || (p.darkMode ? '#334155' : '#cbd5e1')} optional onChange={value => field('borderColor', value)} /><Color label="Accent color" value={p.accentColor} fallback={(p.theme === 'neon' ? NEON_VARIANTS[p.neonVariant] : THEMES[p.theme].accent) || (p.darkMode ? '#60a5fa' : '#2563eb')} optional onChange={value => field('accentColor', value)} /><Range label="Corner radius" value={p.radius} min={0} max={24} unit="px" onChange={value => field('radius', value)} /></section>}
      {section === 'text' && <Color label="Secondary text color" value={p.subtleColor} fallback={THEMES[p.theme].subtle || (p.darkMode ? '#aab8cf' : '#64748b')} optional onChange={value => field('subtleColor', value)} />}
      {section === 'controls' && <><Color label="Card and dialog color" value={p.surfaceColor} fallback={palette[2]} optional onChange={value => field('surfaceColor', value)} /><Color label="Text on accent" value={p.onAccentColor} fallback={THEMES[p.theme].onAccent || (p.darkMode ? '#090d16' : '#ffffff')} optional onChange={value => field('onAccentColor', value)} /></>}
      {section !== 'appearance' && <button type="button" className="personal-reset-section" disabled={section === 'background' && backgroundLoading} onClick={resetSection}>Reset this section</button>}
    </fieldset>
    {message && <p role="status" className="personal-hint">{message}</p>}
    <button className="personal-reset-all" type="button" disabled={saving || backgroundLoading} onClick={reset}>Reset all</button>
    <div className="csv-actions personal-actions"><button type="button" disabled={saving} onClick={onClose}>Cancel</button><button type="button" disabled={saving || backgroundLoading || (!hasChanges && !needsSync)} onClick={() => void save()}>{saving ? 'Saving…' : needsSync && !hasChanges ? isAccount ? 'Retry sync' : 'Retry save' : 'Save changes'}</button></div>
  </div>;
}
