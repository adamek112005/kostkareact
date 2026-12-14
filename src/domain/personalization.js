export const TILE_IDS = Object.freeze(['Best', 'ao5', 'ao12', 'ao50']);
export const STAGE_DEFAULTS = Object.freeze({ cross: '#ffffff', f2l: '#a855f7', oll: '#fff04a', pll: '#ff4159' });
export const DEFAULT_PROFILE = Object.freeze({
  version: 1, theme: 'night', darkMode: true, customColor: '#2563eb', font: 'system', fontSize: 100,
  textColor: null, backgroundColor: null, buttonColor: null, borderColor: null, accentColor: null, radius: 8,
  buttonTextColor: null,
  timer: { size: 100, color: null, font: 'mono' },
  chart: { size: 100, labelSize: 100, showLabels: true, showPercent: false, labelColor: '#101827', outlineColor: '#ffffff', outlineWidth: 14, labelFont: 'system', colors: STAGE_DEFAULTS },
  tiles: { size: 100, color: null, textColor: null, colors: {}, showName: true, showValue: true, showMoves: true, showTps: true, order: TILE_IDS, visible: TILE_IDS },
});

const object = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const hex = (value, fallback = null) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
const bounded = (value, fallback, min, max) => typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
const bool = (value, fallback) => typeof value === 'boolean' ? value : fallback;
const choice = (value, options, fallback) => options.includes(value) ? value : fallback;

export function normalizePersonalization(input) {
  const source = object(input), chart = object(source.chart), colors = object(chart.colors), tiles = object(source.tiles), timer = object(source.timer), tileColors = object(tiles.colors);
  const theme = choice(source.theme === 'dark' ? 'night' : source.theme, ['night', 'light', 'blue', 'purple', 'green', 'custom'], 'night');
  const order = Array.isArray(tiles.order) ? [...new Set(tiles.order.filter(id => TILE_IDS.includes(id)))] : [];
  for (const id of TILE_IDS) if (!order.includes(id)) order.push(id);
  return {
    version: 1,
    theme, darkMode: theme === 'night' || bool(source.darkMode, false),
    customColor: hex(source.customColor, '#2563eb'),
    font: choice(source.font, ['system', 'sans', 'serif', 'mono', 'verdana', 'trebuchet'], 'system'),
    fontSize: bounded(source.fontSize, 100, 85, 125),
    textColor: hex(source.textColor), backgroundColor: hex(source.backgroundColor), buttonColor: hex(source.buttonColor),
    borderColor: hex(source.borderColor), accentColor: hex(source.accentColor), buttonTextColor: hex(source.buttonTextColor), radius: bounded(source.radius, 8, 0, 24),
    timer: { size: bounded(timer.size, 100, 70, 130), color: hex(timer.color), font: choice(timer.font, ['system', 'sans', 'serif', 'mono', 'verdana', 'trebuchet'], 'mono') },
    chart: { size: bounded(chart.size, 100, 70, 140), labelSize: bounded(chart.labelSize, 100, 70, 130),
      showLabels: bool(chart.showLabels, true), showPercent: bool(chart.showPercent, false), labelColor: hex(chart.labelColor, '#101827'), outlineColor: hex(chart.outlineColor, '#ffffff'),
      outlineWidth: bounded(chart.outlineWidth, 14, 0, 30), labelFont: choice(chart.labelFont, ['system', 'mono'], 'system'),
      colors: Object.fromEntries(Object.entries(STAGE_DEFAULTS).map(([key, fallback]) => [key, hex(colors[key], fallback)])) },
    tiles: { size: bounded(tiles.size, 100, 75, 135), color: hex(tiles.color), textColor: hex(tiles.textColor),
      colors: Object.fromEntries(TILE_IDS.map(id => [id, hex(tileColors[id])])), showName: bool(tiles.showName, true), showValue: bool(tiles.showValue, true),
      showMoves: bool(tiles.showMoves, true), showTps: bool(tiles.showTps, true), order,
      visible: Array.isArray(tiles.visible) ? [...new Set(tiles.visible.filter(id => TILE_IDS.includes(id)))] : [...TILE_IDS] },
  };
}

export function profileVariables(profile) {
  const p = normalizePersonalization(profile);
  const fonts = { system: 'system-ui, sans-serif', sans: 'Arial, sans-serif', serif: 'Georgia, serif', mono: 'monospace', verdana: 'Verdana, sans-serif', trebuchet: 'Trebuchet MS, sans-serif' };
  return { '--personal-font': fonts[p.font], '--personal-font-size': `${p.fontSize}%`, '--personal-radius': `${p.radius}px`,
    '--personal-chart-size': `${p.chart.size / 100}`, '--personal-chart-label-size': `${p.chart.labelSize / 100}`,
    '--personal-chart-label-display': p.chart.showLabels ? 'block' : 'none', '--personal-chart-label-color': p.chart.labelColor,
    '--personal-chart-percent-display': p.chart.showLabels && p.chart.showPercent ? 'block' : 'none',
    '--personal-chart-time-shift': p.chart.showLabels && p.chart.showPercent ? '-2px' : '0px',
    '--personal-chart-outline-color': p.chart.outlineColor, '--personal-chart-outline-width': `${p.chart.outlineWidth / 10}px`,
    '--personal-chart-label-font': fonts[p.chart.labelFont], '--personal-tile-size': `${p.tiles.size / 100}`,
    '--personal-timer-size': `${p.timer.size / 100}`, '--personal-timer-font': fonts[p.timer.font],
    ...(p.textColor && { '--text': p.textColor }), ...(p.backgroundColor && { '--page-bg': p.backgroundColor }),
    ...(p.buttonColor && { '--personal-button-bg': p.buttonColor }), ...(p.buttonTextColor && { '--personal-button-text': p.buttonTextColor }),
    ...(p.timer.color && { '--personal-timer-color': p.timer.color }), ...(p.tiles.textColor && { '--personal-tile-text': p.tiles.textColor }),
    ...(p.borderColor && { '--border': p.borderColor }),
    ...(p.accentColor && { '--accent': p.accentColor }), ...(p.tiles.color && { '--personal-tile-bg': p.tiles.color }),
    ...Object.fromEntries(Object.entries(p.chart.colors).map(([key, value]) => [`--stage-${key}`, value])) };
}
