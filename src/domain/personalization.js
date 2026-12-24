import { normalizeShortcuts } from './cubeShortcuts.js';
import { normalizePreferences } from './algorithmPreferences.js';
import { recentSettings } from './recentColumns.js';
import { THEMES, NEON_VARIANTS, themeVariables, themeDesign } from './themes.js';

import { TILE_IDS, METRICS, FONTS, normalizeHome, tileOrder } from './homeLayout.js';
export { TILE_IDS };
export const STAGE_DEFAULTS = Object.freeze({ cross: '#ffffff', f2l: '#a855f7', oll: '#fff04a', pll: '#ff4159' });
export const CUBE_TEXTURES = Object.freeze({ cubert:'Cubert', classic:'Classic', glossy:'Glossy', carbon:'Carbon' });
export const DEFAULT_PROFILE = Object.freeze({
  version: 1, improveReadability: true, cubeTexture:'cubert', theme: 'night', darkMode: true, neonVariant: 'pink', customColor: '#2563eb', font: 'system', fontSize: 100,
  fontWeight: 400, letterSpacing: 0, backgroundMode: 'theme', lastBackgroundMode: 'theme', backgroundOverlay: 82,
  textColor: null, subtleColor: null, backgroundColor: null, surfaceColor: null, buttonColor: null, borderColor: null, accentColor: null, onAccentColor: null, radius: 8,
  buttonTextColor: null,
  navTimerSize: 56,
  timer: { size: 100, color: null, font: 'mono' },
  chart: { size: 100, labelSize: 100, showLabels: true, showPercent: false, labelColor: '#101827', outlineColor: '#ffffff', outlineWidth: 14, labelFont: 'system', colors: STAGE_DEFAULTS },
  home: normalizeHome(null, TILE_IDS),
  shortcuts: normalizeShortcuts(),
  algorithmPreferences: {},
  statsTheme: 'inherit', statsNeon: 'pink', statsDark: true, statsColor: '#2563eb',
  tiles: { metrics: {}, size: 100, color: null, textColor: null, colors: {}, showName: true, showValue: true, ...recentSettings(), order: TILE_IDS, visible: TILE_IDS },
});

const object = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const hex = (value, fallback = null) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
const bounded = (value, fallback, min, max) => typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
const bool = (value, fallback) => typeof value === 'boolean' ? value : fallback;
const choice = (value, options, fallback) => options.includes(value) ? value : fallback;

export function normalizePersonalization(input) {
  const source = object(input), chart = object(source.chart), colors = object(chart.colors), tiles = object(source.tiles), timer = object(source.timer), tileColors = object(tiles.colors);
  const legacyTheme = source.theme === 'dark' ? 'night' : source.theme === 'daylight' ? 'light' : source.theme;
  const theme = choice(legacyTheme, Object.keys(THEMES), 'night');
  const order = tileOrder(tiles.order);
  const metrics = Object.fromEntries(order.map(id => [id, choice(tiles.metrics?.[id], METRICS, TILE_IDS.includes(id) ? id : 'ao100')]));
  return {
    version: 1,
    navTimerSize: bounded(source.navTimerSize, DEFAULT_PROFILE.navTimerSize, 44, 76),
    shortcuts: normalizeShortcuts(source.shortcuts),
    improveReadability: bool(source.improveReadability, true),
    cubeTexture: choice(source.cubeTexture, Object.keys(CUBE_TEXTURES), DEFAULT_PROFILE.cubeTexture),
    theme, darkMode: THEMES[theme].dark === null ? bool(source.darkMode, false) : THEMES[theme].dark,
    neonVariant: choice(source.neonVariant, Object.keys(NEON_VARIANTS), 'pink'),
    statsTheme: choice(source.statsTheme, Object.keys(THEMES), 'inherit'),
    statsNeon: choice(source.statsNeon, Object.keys(NEON_VARIANTS), 'pink'),
    statsDark: bool(source.statsDark, true),
    statsColor: hex(source.statsColor, '#2563eb'),
    customColor: hex(source.customColor, '#2563eb'),
    font: choice(source.font, ['system', 'sans', 'serif', 'mono', 'verdana', 'trebuchet'], 'system'),
    fontSize: bounded(source.fontSize, 100, 85, 125), fontWeight: choice(source.fontWeight, [400, 500, 600, 700], 400),
    letterSpacing: bounded(source.letterSpacing, 0, -2, 10),
    backgroundMode: choice(source.backgroundMode, ['theme', 'custom', 'none'], 'custom'),
    lastBackgroundMode: choice(source.lastBackgroundMode, ['theme', 'custom'], source.backgroundMode === 'custom' || !Object.hasOwn(source, 'backgroundMode') ? 'custom' : 'theme'),
    backgroundOverlay: bounded(source.backgroundOverlay, Object.hasOwn(source, 'backgroundMode') ? 82 : 0, 0, 95),
    textColor: hex(source.textColor), subtleColor: hex(source.subtleColor), backgroundColor: hex(source.backgroundColor), surfaceColor: hex(source.surfaceColor), buttonColor: hex(source.buttonColor),
    borderColor: hex(source.borderColor), accentColor: hex(source.accentColor), onAccentColor: hex(source.onAccentColor), buttonTextColor: hex(source.buttonTextColor), radius: bounded(source.radius, 8, 0, 24),
    timer: { size: bounded(timer.size, 100, 70, 130), color: hex(timer.color), font: choice(timer.font, ['system', 'sans', 'serif', 'mono', 'verdana', 'trebuchet'], 'mono') },
    chart: { size: bounded(chart.size, 100, 70, 140), labelSize: bounded(chart.labelSize, 100, 70, 130),
      showLabels: bool(chart.showLabels, true), showPercent: bool(chart.showPercent, false), labelColor: hex(chart.labelColor, '#101827'), outlineColor: hex(chart.outlineColor, '#ffffff'),
      outlineWidth: bounded(chart.outlineWidth, 14, 0, 30), labelFont: choice(chart.labelFont, Object.keys(FONTS), 'system'),
      colors: Object.fromEntries(Object.entries(STAGE_DEFAULTS).map(([key, fallback]) => [key, hex(colors[key], fallback)])) },
    home: normalizeHome(source.home, order),
    algorithmPreferences: normalizePreferences(source.algorithmPreferences),
    tiles: { metrics, size: bounded(tiles.size, 100, 75, 135), color: hex(tiles.color), textColor: hex(tiles.textColor),
      colors: Object.fromEntries(order.map(id => [id, hex(tileColors[id])])), showName: bool(tiles.showName, true), showValue: bool(tiles.showValue, true),
      ...recentSettings(tiles), order,
      visible: Array.isArray(tiles.visible) ? [...new Set(tiles.visible.filter(id => order.includes(id)))] : [...TILE_IDS] },
  };
}

// Selecting a theme replaces appearance overrides, while keeping layout and
// existing uploaded images; an unsaved preview can always be cancelled.
export function applyThemePreset(input, id) {
  const current = normalizePersonalization(input);
  const theme = Object.hasOwn(THEMES, id) ? id : 'night';
  const design = themeDesign(theme);
  return normalizePersonalization({ ...current, theme,
    font: design.font, fontSize: design.fontSize, fontWeight: design.fontWeight, letterSpacing: design.letterSpacing,
    textColor: null, subtleColor: null, backgroundColor: null, surfaceColor: null, buttonColor: null, buttonTextColor: null, borderColor: null, accentColor: null, onAccentColor: null,
    radius: DEFAULT_PROFILE.radius, backgroundMode: 'theme', lastBackgroundMode: 'theme', backgroundOverlay: design.backgroundOverlay,
    timer: { ...current.timer, font: design.timerFont, size: design.timerSize, color: null },
    chart: { ...current.chart, colors: design.chartColors, labelColor: DEFAULT_PROFILE.chart.labelColor, outlineColor: DEFAULT_PROFILE.chart.outlineColor },
    tiles: { ...current.tiles, color: null, textColor: null, colors: {} },
  });
}

export function statisticsAppearance(p) {
  const theme = p.statsTheme;
  if (!Object.hasOwn(THEMES, theme)) return { 'data-theme':p.theme, 'data-dark':String(p.darkMode) };
  const dark = THEMES[theme].dark ?? p.statsDark;
  const palette = theme === 'night' ? THEMES.night : null;
  return {
    'data-theme':theme, 'data-dark':String(dark), 'data-independent':'true',
    style: {
      '--custom-color':p.statsColor, '--on-accent':dark ? '#090d16' : '#ffffff',
      ...(palette && { '--page-bg':palette.background, '--surface':palette.surface, '--text':palette.text,
        '--subtle':palette.subtle, '--border':palette.border, '--accent':palette.accent }),
      ...themeVariables(theme, p.statsNeon),
    },
  };
}

// Preserve explicit foreground choices. For a custom fill choose the higher
// contrast of white and black using linear sRGB luminance.
export function foregroundFor(color) {
  const [r, g, b] = color.slice(1).match(/../g).map(pair => {
    const c = parseInt(pair, 16) / 255;
    return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b > .179 ? '#000000' : '#ffffff';
}

export function profileVariables(profile) {
  const p = normalizePersonalization(profile);
  const fonts = FONTS;
  return { ...themeVariables(p.theme, p.neonVariant, { backgroundMode: p.backgroundMode, backgroundOverlay: p.backgroundOverlay }),
    '--nav-rise': `${p.navTimerSize - 32}px`,
    '--personal-font': fonts[p.font], '--personal-font-size': `${p.fontSize}%`, '--personal-font-weight': p.fontWeight,
    '--personal-letter-spacing': `${p.letterSpacing / 10}px`, '--personal-radius': `${p.radius}px`,
    '--personal-chart-size': `${p.chart.size / 100}`, '--personal-chart-label-size': `${p.chart.labelSize / 100}`,
    '--personal-chart-label-display': p.chart.showLabels ? 'block' : 'none', '--personal-chart-label-color': p.chart.labelColor,
    '--personal-chart-percent-display': p.chart.showLabels && p.chart.showPercent ? 'block' : 'none',
    '--personal-chart-time-shift': p.chart.showLabels && p.chart.showPercent ? '-2px' : '0px',
    '--personal-chart-outline-color': p.chart.outlineColor, '--personal-chart-outline-width': `${p.chart.outlineWidth / 10}px`,
    '--personal-chart-label-font': fonts[p.chart.labelFont], '--personal-tile-size': `${p.tiles.size / 100}`,
    '--personal-timer-size': `${p.timer.size / 100}`, '--personal-timer-font': fonts[p.timer.font],
    ...(p.textColor && { '--text': p.textColor }), ...(p.subtleColor && { '--subtle': p.subtleColor }), ...(p.backgroundColor && { '--page-bg': p.backgroundColor }), ...(p.surfaceColor && { '--surface': p.surfaceColor }),
    ...(p.buttonColor && { '--personal-button-bg': p.buttonColor, '--personal-button-text': foregroundFor(p.buttonColor) }), ...(p.buttonTextColor && { '--personal-button-text': p.buttonTextColor }),
    ...(p.timer.color && { '--personal-timer-color': p.timer.color }), ...(p.tiles.textColor && { '--personal-tile-text': p.tiles.textColor }),
    ...(p.borderColor && { '--border': p.borderColor }),
    ...(p.accentColor && { '--accent': p.accentColor, '--on-accent': foregroundFor(p.accentColor), '--stats-custom-accent': p.accentColor }), ...(p.onAccentColor && { '--on-accent': p.onAccentColor }), ...(p.tiles.color && { '--personal-tile-bg': p.tiles.color, '--personal-tile-text': p.tiles.textColor || foregroundFor(p.tiles.color) }),
    ...Object.fromEntries(Object.entries(p.chart.colors).map(([key, value]) => [`--stage-${key}`, value])) };
}
