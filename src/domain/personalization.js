export const TILE_IDS = Object.freeze(['Best', 'ao5', 'ao12', 'ao50']);
export const STAGE_DEFAULTS = Object.freeze({ cross: '#ffffff', f2l: '#a855f7', oll: '#fff04a', pll: '#ff4159' });
export const DEFAULT_PROFILE = Object.freeze({
  version: 1, theme: 'dark', customColor: '#2563eb', font: 'system', fontSize: 100,
  textColor: null, backgroundColor: null, buttonColor: null, borderColor: null, accentColor: null, radius: 8,
  chart: { size: 100, labelSize: 100, showLabels: true, labelColor: '#101827', outlineColor: '#ffffff', colors: STAGE_DEFAULTS },
  tiles: { size: 100, color: null, showName: true, showValue: true, showMoves: true, showTps: true, order: TILE_IDS, visible: TILE_IDS },
});

const object = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const hex = (value, fallback = null) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
const bounded = (value, fallback, min, max) => typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
const bool = (value, fallback) => typeof value === 'boolean' ? value : fallback;
const choice = (value, options, fallback) => options.includes(value) ? value : fallback;

export function normalizePersonalization(input) {
  const source = object(input), chart = object(source.chart), colors = object(chart.colors), tiles = object(source.tiles);
  const order = Array.isArray(tiles.order) ? [...new Set(tiles.order.filter(id => TILE_IDS.includes(id)))] : [];
  for (const id of TILE_IDS) if (!order.includes(id)) order.push(id);
  return {
    version: 1,
    theme: choice(source.theme, ['dark', 'light', 'blue', 'purple', 'green', 'custom'], 'dark'),
    customColor: hex(source.customColor, '#2563eb'),
    font: choice(source.font, ['system', 'sans', 'serif', 'mono'], 'system'),
    fontSize: bounded(source.fontSize, 100, 85, 125),
    textColor: hex(source.textColor), backgroundColor: hex(source.backgroundColor), buttonColor: hex(source.buttonColor),
    borderColor: hex(source.borderColor), accentColor: hex(source.accentColor), radius: bounded(source.radius, 8, 0, 24),
    chart: { size: bounded(chart.size, 100, 70, 140), labelSize: bounded(chart.labelSize, 100, 70, 130),
      showLabels: bool(chart.showLabels, true), labelColor: hex(chart.labelColor, '#101827'), outlineColor: hex(chart.outlineColor, '#ffffff'),
      colors: Object.fromEntries(Object.entries(STAGE_DEFAULTS).map(([key, fallback]) => [key, hex(colors[key], fallback)])) },
    tiles: { size: bounded(tiles.size, 100, 75, 135), color: hex(tiles.color), showName: bool(tiles.showName, true), showValue: bool(tiles.showValue, true),
      showMoves: bool(tiles.showMoves, true), showTps: bool(tiles.showTps, true), order,
      visible: Array.isArray(tiles.visible) ? [...new Set(tiles.visible.filter(id => TILE_IDS.includes(id)))] : [...TILE_IDS] },
  };
}

export function profileVariables(profile) {
  const p = normalizePersonalization(profile);
  const fonts = { system: 'system-ui, sans-serif', sans: 'Arial, sans-serif', serif: 'Georgia, serif', mono: 'monospace' };
  return { '--personal-font': fonts[p.font], '--personal-font-size': `${p.fontSize}%`, '--personal-radius': `${p.radius}px`,
    '--personal-chart-size': `${p.chart.size / 100}`, '--personal-chart-label-size': `${p.chart.labelSize / 100}`,
    '--personal-chart-label-display': p.chart.showLabels ? 'block' : 'none', '--personal-chart-label-color': p.chart.labelColor,
    '--personal-chart-outline-color': p.chart.outlineColor, '--personal-tile-size': `${p.tiles.size / 100}`,
    ...(p.textColor && { '--text': p.textColor }), ...(p.backgroundColor && { '--page-bg': p.backgroundColor }),
    ...(p.buttonColor && { '--personal-button-bg': p.buttonColor }), ...(p.borderColor && { '--border': p.borderColor }),
    ...(p.accentColor && { '--accent': p.accentColor }), ...(p.tiles.color && { '--personal-tile-bg': p.tiles.color }),
    ...Object.fromEntries(Object.entries(p.chart.colors).map(([key, value]) => [`--stage-${key}`, value])) };
}
