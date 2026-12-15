export const NEON_VARIANTS = Object.freeze({ pink: '#ff00e5', blue: '#00e5ff', green: '#a6ff00', purple: '#c98aff' });

const theme = (label, dark, background, surface, text, subtle, border, accent, onAccent, decoration = '') =>
  ({ label, dark, background, surface, text, subtle, border, accent, onAccent, decoration });

// Null mode means the existing light/dark switch remains available.
export const THEMES = Object.freeze({
  night: theme('Night', true, '#090d16', '#131b2e', '#f1f5f9', '#aab8cf', '#334155', '#60a5fa', '#090d16'),
  light: theme('Daylight', false, '#f8fafc', '#ffffff', '#0f172a', '#64748b', '#cbd5e1', '#2563eb', '#ffffff'),
  midnight: theme('Midnight', true, '#090711', '#211333', '#f8f1ff', '#d2bedf', '#69487f', '#873bce', '#ffffff', 'radial-gradient(ellipse at 75% 0%, #873bce24, transparent 52%)'),
  neon: theme('Neon', true, '#0b0819', '#1d1730', '#fbf7ff', '#d2c7dc', '#715584', '#ff00e5', '#10051a', 'radial-gradient(ellipse at 85% 0%, #ff00e520, transparent 52%)'),
  ocean: theme('Ocean', true, '#071b33', '#0b314c', '#effbff', '#b6dce8', '#27728d', '#22d3ee', '#071b33'),
  emerald: theme('Emerald', true, '#071a12', '#064e3b', '#effff7', '#b7dec9', '#38896a', '#10b981', '#071a12'),
  sand: theme('Sand', false, '#f5f0e6', '#fffaf1', '#302419', '#66533f', '#d6c6a8', '#806b50', '#ffffff'),
  graphite: theme('Graphite', true, '#171717', '#383838', '#ffffff', '#d4d4d4', '#777777', '#d4d4d4', '#171717'),
  sunset: theme('Sunset', true, '#26101f', '#45203b', '#fff2f4', '#f1c1cf', '#9c4a67', '#ff6b35', '#250e18', 'radial-gradient(ellipse at 85% 0%, #e8436229, transparent 55%)'),
  arctic: theme('Arctic', false, '#eaf7ff', '#ffffff', '#0b3045', '#426777', '#b9e6f7', '#38bdf8', '#082b40'),
  crimson: theme('Crimson', true, '#16080d', '#3c1020', '#fff2f5', '#e7bec8', '#984056', '#e11d48', '#ffffff'),
  vaporwave: theme('Vaporwave', true, '#241044', '#40205e', '#fff2ff', '#e7c7f1', '#8660a4', '#f05bce', '#241044', 'radial-gradient(ellipse at 85% 0%, #36c5ff20, transparent 53%)'),
  blue: { label: 'Blue', dark: null, preview: ['#dbeafe', '#172554', '#eff6ff'], darkPreview: ['#071629', '#eff6ff', '#132d4b'] },
  purple: { label: 'Purple', dark: null, preview: ['#ede9fe', '#2e1065', '#f5f3ff'], darkPreview: ['#1b102c', '#f5f0ff', '#32204b'] },
  green: { label: 'Green', dark: null, preview: ['#dcfce7', '#052e16', '#f0fdf4'], darkPreview: ['#071f19', '#edfff5', '#173a2d'] },
  custom: { label: 'Custom', dark: null, preview: ['#f8fafc', '#101827', '#ffffff'], darkPreview: ['#131725', '#f8fafc', '#20293a'] },
});

export const THEME_GROUPS = Object.freeze([
  { label: 'Classic', items: ['night', 'light', 'midnight'] },
  { label: 'Futuristic', items: ['neon', 'vaporwave'] },
  { label: 'Colorful', items: ['ocean', 'emerald', 'sunset', 'crimson'] },
  { label: 'Minimal', items: ['sand', 'graphite', 'arctic'] },
  { label: 'Color palettes', items: ['blue', 'purple', 'green', 'custom'] },
]);

// Every preset defines typography and chart colors as well as its surface palette.
// Image names refer to bundled photos; a missing file leaves the solid color visible.
const designs = {
  night: ['system', 100, 400, 0, '#a855f7'], light: ['system', 100, 400, 0, '#a855f7'],
  midnight: ['sans', 100, 400, 2, '#ad75e7'], neon: ['trebuchet', 100, 500, 3, '#c98aff'],
  ocean: ['sans', 100, 400, 0, '#22a6c1', 'ocean.jpg'], emerald: ['sans', 100, 400, 0, '#10b981'],
  sand: ['serif', 100, 400, 0, '#997a58'], graphite: ['sans', 100, 400, 1, '#9b8cb3'],
  sunset: ['trebuchet', 100, 400, 1, '#c452a4', 'sunrise.jpg'], arctic: ['sans', 100, 400, 0, '#51a9cc'],
  crimson: ['serif', 100, 400, 0, '#bd638a'], vaporwave: ['trebuchet', 100, 500, 3, '#bd8eff'],
  blue: ['system', 100, 400, 0, '#8b7ad9'], purple: ['system', 100, 400, 0, '#a855f7'],
  green: ['system', 100, 400, 0, '#50ad80'], custom: ['system', 100, 400, 0, '#a855f7'],
};

export function themeDesign(id) {
  const [font, fontSize, fontWeight, letterSpacing, f2lColor, image] = designs[id] || designs.night;
  return { font, fontSize, fontWeight, letterSpacing, timerFont: 'mono', timerSize: 100,
    chartColors: { cross: '#ffffff', f2l: f2lColor, oll: '#fff04a', pll: '#ff4159' },
    image: image || null, backgroundOverlay: 82 };
}

export function themePreview(id, darkMode, neonVariant = 'pink') {
  const item = THEMES[id] || THEMES.night;
  if (id === 'neon') return [item.background, NEON_VARIANTS[neonVariant] || NEON_VARIANTS.pink, item.surface];
  return item.preview ? (darkMode ? item.darkPreview : item.preview) : [item.background, item.text, item.surface];
}

export function themeVariables(id, neonVariant, { backgroundMode = 'theme', backgroundOverlay = 82 } = {}) {
  const item = THEMES[id];
  // The original palettes have pre-existing CSS and remain unchanged.
  if (!item || item.dark === null || id === 'night' || id === 'light') return {};
  const accent = id === 'neon' ? (NEON_VARIANTS[neonVariant] || NEON_VARIANTS.pink) : item.accent;
  const design = themeDesign(id);
  const decoration = id === 'neon' ? `radial-gradient(ellipse at 85% 0%, ${accent}20, transparent 52%)` : item.decoration;
  const opacity = Math.max(0, Math.min(95, Number.isFinite(backgroundOverlay) ? backgroundOverlay : 82)) / 100;
  const base = import.meta.env?.BASE_URL || '/';
  const image = design.image && backgroundMode === 'theme' ? `linear-gradient(rgba(0, 0, 0, ${opacity}), rgba(0, 0, 0, ${opacity})), url("${base}theme-backgrounds/${design.image}")` : '';
  return { '--page-bg': item.background, '--surface': item.surface, '--text': id === 'neon' ? accent : item.text, '--subtle': item.subtle, '--theme-timer-running': accent,
    '--border': item.border, '--accent': accent, '--on-accent': item.onAccent,
    ...(backgroundMode !== 'none' && (image || decoration) && { '--theme-background': image || decoration }) };
}
