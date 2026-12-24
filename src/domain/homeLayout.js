import { normalizeScale } from './homePosition.js';
export const TILE_IDS = Object.freeze(['Best', 'ao5', 'ao12', 'ao50']);
export const METRICS = [...TILE_IDS, 'ao100', 'Last', 'Moves', 'TPS', 'Fluency', 'Solves', 'Text'];
export const FONTS = { system: 'system-ui, sans-serif', sans: 'Arial, sans-serif', serif: 'Georgia, serif', mono: 'monospace', verdana: 'Verdana, sans-serif', trebuchet: 'Trebuchet MS, sans-serif' };
export const HOME_ELEMENTS = {
  connect: 'Connect', battery: 'Battery', session:'Session selector', menu: 'Menu', previous: 'Previous scramble',
  reset: 'Reset cube', next: 'Next scramble', scramble: 'Scramble & bubble', cube: 'Cube',
  timer: 'Timer', tps: 'TPS', fluency: 'Fluency', moves: 'Move count', hint: 'Timer status',
  inspection: 'Inspection', dnf: 'DNF', chart: 'Pie chart', recentGroup: 'Recent solves', recent: 'Recent title',
  notice: 'Notifications', more: 'Show more', result: 'Result cards',
};
const REQUIRED = ['scramble', 'cube', 'menu', 'connect', 'timer'];
export const canHide = id => Object.hasOwn(HOME_ELEMENTS,id) && !REQUIRED.includes(id);
export const recentPart = id => ['recent','more','result'].includes(id);
export function setVisibility(profile, id, visible) {
  if (!canHide(id)) return profile;
  const items = profile.home.items;
  return { ...profile, home:{ ...profile.home, items:{ ...items, [id]:{ ...items[id], hidden:!visible } } } };
}

export const HOME_LABELS = {
  connect: 'Connect', reset: 'Reset cube', inspection: 'Start inspection', dnf: 'DNF',
  recent: 'Recent solves', more: 'Show more', statistics: 'Statistics', hint: 'Connect cube or hold to start',
};
export const TILE_SHAPES = { auto: 'Default', square: 'Square', diamond: 'Diamond', circle: 'Circle' };
export const BUBBLES = { auto: 'Auto · Cubert', speech: 'Classic', thought: 'Thought', cloud: 'Cloud', comic: 'Comic', card: 'Card', plain: 'Plain' };
export const ICONS = {
  battery: ['Battery', 'Bolt', 'Ring'], menu: ['Sliders', 'Gear', 'Dots'],
  fluency: ['Vial', 'Drop', 'Ring'], tps: ['Text', 'Bolt', 'Gauge'], connect: ['Bluetooth', 'Signal'],
  reset: ['Text', 'Restart', 'Cube'], previous: ['Arrow', 'Chevron'], next: ['Arrow', 'Chevron'],
  statistics: ['Text', 'Bars', 'Pie'], more: ['Text', 'List', 'Dots'], moves: ['Text', 'Cube', 'List'],
};
const EXTRA_IDS = Array.from({ length: 8 }, (_, i) => 'extra' + (i + 1));
const validIds = [...TILE_IDS, ...EXTRA_IDS];
export const TIMER_ROWS = ['controls', 'scramble', 'cube', 'timer'];
export const EXAMPLE_CHART = { crossColor: 'white', stages: [1400, 5100, 2200, 3200], stageDetails: [] };
export const EXAMPLE_VALUES = { Best: '8.34', ao5: '11.28', ao12: '12.04', ao50: '12.68', ao100: '13.07', Last: '11.90', Moves: '62', TPS: '5.21', Fluency: '78%', Solves: '120' };

function ordered(input, allowed, required) {
  const values = Array.isArray(input) ? input.filter(key => allowed.includes(key)) : [];
  return [...new Set([...values, ...required])];
}
export const tileOrder = order => ordered(order, validIds, TILE_IDS);
export const nextTileId = tiles => EXTRA_IDS.find(id => !tiles.order.includes(id));
export const metricFor = (tiles, id) => tiles.metrics?.[id] ?? id;
export const tileLabel = (profile, id) => profile.home.items[tileKey(id)]?.text?.trim() || metricFor(profile.tiles,id);
export function tileContent(profile, id) {
  if (metricFor(profile.tiles, id) === 'Text') return { name: true, value: false };
  const mode = profile.home.items[tileKey(id)]?.content;
  return mode ? { name: mode !== 'value', value: mode !== 'name' } :
    { name: profile.tiles.showName, value: profile.tiles.showValue || !profile.tiles.showName };
}
export const tileKey = id => 'tile-' + id;

const limits = { x: [-14, 14], y: [-12, 24], size: [75, 135], radius: [0, 48], textSize: [75, 135],
  weight: [300, 900], opacity: [0, 100], tail: [10, 90], padding: [0, 24], borderWidth: [0, 4], spacing: [-1, 4] };
export function normalizeHome(home, ids) {
  const rows = ordered(home?.rows, TIMER_ROWS, TIMER_ROWS);
  const items = {};
  // Keep the legacy navigation label and icon without exposing a movable button.
  const keys = [...Object.keys(HOME_ELEMENTS), 'statistics', ...ids.map(tileKey)];
  for (const id of keys) {
    const source = home?.items?.[id];
    if (!source || typeof source !== 'object') continue;
    const style = {};
    for (const [key, [min, max]] of Object.entries(limits)) {
      if (Number.isFinite(source[key])) style[key] = Math.min(max, Math.max(min, Math.round(source[key])));
    }
    for (const key of ['color', 'background', 'border']) {
      if (typeof source[key] === 'string' && /^#[0-9a-f]{6}$/i.test(source[key])) style[key] = source[key];
    }
    if (typeof source.font === 'string' && Object.hasOwn(FONTS, source.font)) style.font = source.font;
    if (typeof source.italic === 'boolean') style.italic = source.italic;
    if (['start','center','end'].includes(source.align)) style.align = source.align;
    if ((id === 'connect' || id === 'session') && source.iconOnly === true) style.iconOnly = true;
    if (id === 'session' && source.hideName === true && !style.iconOnly) style.hideName = true;
    if (ICONS[id]?.includes(source.icon)) style.icon = source.icon;
    if (id === 'connect') {
      // Older profiles used the Text icon to hide Bluetooth outside icon-only mode.
      if (source.icon === 'Text' && !style.iconOnly) style.showConnectionIcon = false;
      for (const key of ['showConnectionIcon','showBatteryIcon','showBatteryPercent']) {
        if (source[key] === false) style[key] = false;
      }
    }
    if (id === 'chart' && ['center','left','right','above','below'].includes(source.placement)) style.placement = source.placement;
    if (id.startsWith('tile-') && ['both','name','value'].includes(source.content)) style.content = source.content;
    if ((id.startsWith('tile-') || HOME_LABELS[id]) && typeof source.text === 'string' && (source.text || id === 'connect')) style.text = source.text.slice(0,100);
    if (canHide(id) && source.hidden === true) style.hidden = true;
    // Individual rows, heading and Show more now share one layout anchor.
    if (recentPart(id)) { delete style.x; delete style.y; }
    if ((id.startsWith('tile-') || id === 'result') && typeof source.tileShape === 'string' && Object.hasOwn(TILE_SHAPES, source.tileShape)) style.tileShape = source.tileShape;
    for (const key of ['frame','fill']) if (typeof source[key] === 'boolean') style[key] = source[key];
    if (id === 'scramble' && typeof source.shape === 'string' && Object.hasOwn(BUBBLES, source.shape)) style.shape = source.shape;
    if (id === 'scramble' && source.shape === 'rounded') {
      style.shape = 'speech';
      style.radius ??= 40;
    }
    if (Object.keys(style).length) items[id] = style;
  }
  const positions = {};
  for (const id of keys) {
    if (recentPart(id)) continue;
    const pt = home?.positions?.[id];
    if (Number.isFinite(pt?.x) && Number.isFinite(pt?.y)) {
      positions[id] = { ...normalizeScale(id,pt), x: Math.max(0, Math.min(1, pt.x)), y: Math.max(0, Math.min(id === 'statistics' ? 1 : 10000, pt.y)) };
    }
  }
  return { rows, items, positions };
}

export function resetHomeLayout(profile) {
  const items = {};
  for (const [id, settings] of Object.entries(profile.home.items)) {
    const { x, y, placement, ...style } = settings;
    if (Object.keys(style).length) items[id] = style;
  }
  return { ...profile, home: { rows: [...TIMER_ROWS], positions: {}, items },
    tiles: { ...profile.tiles, order: [...TILE_IDS, ...profile.tiles.order.filter(id => !TILE_IDS.includes(id))] } };
}

export function changeTile(profile, action, id, value) {
  const tiles = profile.tiles;
  const order = [...tiles.order], visible = [...tiles.visible], metrics = { ...tiles.metrics }, colors = { ...tiles.colors };
  const items = { ...profile.home.items };
  const index = order.indexOf(id);
  if (action === 'add' || action === 'duplicate') {
    const extra = nextTileId(tiles);
    if (!extra || (action === 'duplicate' && index < 0)) return profile;
    const duplicate = action === 'duplicate';
    order.splice(duplicate ? index + 1 : order.length, 0, extra);
    visible.push(extra);
    metrics[extra] = duplicate ? metricFor(tiles, id) : 'ao100';
    if (duplicate) {
      items[tileKey(extra)] = items[tileKey(id)];
      colors[extra] = colors[id];
    }
  } else if (index < 0) return profile;
  else if (action === 'metric' && METRICS.includes(value)) metrics[id] = value;
  else if (action === 'move' && order[index + value]) {
    order.splice(index, 1);
    order.splice(index + value, 0, id);
  } else if (action === 'show' && !visible.includes(id)) visible.push(id);
  else if (action === 'hide' || action === 'remove') {
    if (visible.includes(id)) visible.splice(visible.indexOf(id), 1);
    if (action === 'remove' && !TILE_IDS.includes(id)) {
      order.splice(index, 1);
      delete items[tileKey(id)];
      delete colors[id];
      delete metrics[id];
    }
  }
  const positions = { ...profile.home.positions };
  if (!order.includes(id)) delete positions[tileKey(id)];
  return { ...profile, home: { ...profile.home, items, positions }, tiles: { ...tiles, order, visible, metrics, colors } };
}

// Use normal layout for reordering and reserved vertical space for offsets.
// Keep appearance overrides local so untouched elements still inherit the theme.
export function elementProps(profile, id, extra = {}) {
  const item = profile.home.items[id] || {};
  const style = { ...extra };
  if (item.x) style.translate = `${item.x}px 0`;
  if (item.y) {
    if (id === 'statistics') style.bottom = `max(env(safe-area-inset-bottom), calc(.75rem - ${item.y}px), 0px)`;
    else {
      style.position = 'relative';
      style.top = item.y + 'px';
      if (item.y > 0) style.marginBlockEnd = item.y + 'px';
    }
  }
  if (item.size != null) style['--item-size'] = item.size / 100;
  if (item.font) style.fontFamily = FONTS[item.font];
  if (item.weight) style.fontWeight = item.weight;
  if (item.italic != null) style.fontStyle = item.italic ? 'italic' : 'normal';
  if (item.textSize) style['--item-text'] = item.textSize / 100;
  if (item.spacing != null) style.letterSpacing = item.spacing + 'px';
  if (item.align) style.textAlign = item.align;
  if (item.tileShape === 'circle') style.borderRadius = '50%';
  else if (item.radius != null) style.borderRadius = item.radius + 'px';
  if (item.padding != null) style.padding = item.padding + 'px';
  if (item.color) style.color = item.color;
  if (item.border && item.borderWidth == null) style.border = '1px solid ' + item.border;
  if (item.borderWidth != null) style.border = item.borderWidth + 'px solid ' + (item.border || 'var(--border)');
  if (item.background || item.opacity != null) {
    const fill = item.background || (id.startsWith('tile-') ? 'var(--individual-tile-bg, var(--personal-tile-bg, var(--surface)))' : 'var(--surface)');
    style.background = `color-mix(in srgb, ${fill} ${item.opacity ?? 100}%, transparent)`;
  }
  if (item.frame === false) style.border = 'none';
  if (item.fill === false) style.background = 'transparent';
  if (item.frame === false || item.fill === false) style.boxShadow = 'none';
  if (id === 'scramble') {
    style['--bubble-tail'] = (item.tail ?? 50) + '%';
    if (item.border) style['--border'] = item.border;
    if (item.shape === 'cloud') {
      style['--cloud-fill'] = style.background || 'var(--surface)';
      style['--cloud-width'] = (item.frame === false ? 0 : item.borderWidth ?? 1) + 'px';
      style.background = 'transparent';
      style.border = 'none';
    }
    if (item.shape === 'comic') {
      style['--comic-width'] = (item.frame === false ? 0 : item.borderWidth ?? 2) + 'px';
      if (item.radius != null) style['--comic-corner'] = item.radius + 'px';
      if (style.background) style['--comic-fill'] = style.background;
      style.border = 'var(--comic-width) solid transparent';
    }
  }
  if (item.tileShape === 'diamond') {
    style['--diamond-fill'] = style.background || (id === 'result' ? 'var(--personal-tile-bg, var(--surface))' : 'var(--individual-tile-bg, var(--personal-tile-bg, var(--personal-button-bg, var(--surface))))');
    style['--diamond-line'] = item.frame === false ? 'transparent' : item.border || 'var(--border)';
    style['--diamond-width'] = (item.borderWidth ?? 1) + 'px';
    style.border = 'none';
    style.background = 'transparent';
  }
  return { 'data-home': id, 'data-hidden': canHide(id) && item.hidden === true ? true : undefined, 'data-frame': item.frame, 'data-fill': item.fill, 'data-shape': item.tileShape, 'data-custom': Object.keys(item).join(' ') || undefined, style };
}

// Only appearance is shared. Each card keeps its metric, title and placement.
const tileStyleKeys = ['tileShape','size','radius','borderWidth','border','padding','opacity',
  'frame','fill','textSize','font','weight','italic','spacing','color'];
export function editAllTileStyles(profile, key, value) {
  const { tiles, home } = profile;
  const items = { ...home.items };
  const colors = { ...tiles.colors };
  for (const id of tiles.order) {
    const name = tileKey(id);
    const item = { ...items[name] };
    if (key === 'reset') {
      for (const field of tileStyleKeys) delete item[field];
      colors[id] = null;
    } else if (key === 'fillColor') colors[id] = value;
    else if (tileStyleKeys.includes(key)) item[key] = value;
    items[name] = item;
  }
  return { ...profile, tiles:{ ...tiles, colors }, home:{ ...home, items } };
}
