import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROFILE, normalizePersonalization, profileVariables, applyThemePreset, TILE_IDS } from './personalization.js';
import { HOME_ELEMENTS, canHide } from './homeLayout.js';

test('statistics stays in navigation and is not an editable home button', () => {
  assert.equal(Object.hasOwn(HOME_ELEMENTS, 'statistics'), false);
  assert.equal(canHide('statistics'), false);
  const p = normalizePersonalization({home:{items:{statistics:{text:'Stats', icon:'Pie', hidden:true}}}});
  assert.equal(p.home.items.statistics.text, 'Stats');
  assert.equal(p.home.items.statistics.icon, 'Pie');
  assert.ok(!p.home.items.statistics.hidden);
});

test('timer button size survives profile saves and theme changes within touch limits', () => {
  for (const [input, expected] of [[undefined,56],[NaN,56],['60',56],[12,44],[95,76],[52,52],[63.8,64]]) {
    const profile = normalizePersonalization({ navTimerSize: input });
    assert.equal(profile.navTimerSize, expected);
    assert.equal(applyThemePreset(JSON.parse(JSON.stringify(profile)), 'light').navTimerSize, expected);
  }
});

test('photo readability is optional and safe for older profiles', () => {
  assert.equal(normalizePersonalization({}).improveReadability, true);
  assert.equal(normalizePersonalization({ improveReadability: false }).improveReadability, false);
});

test('automatic contrast respects manually selected foreground colors', () => {
  const profile = { buttonColor: '#ffffff', accentColor: '#111111', tiles: { color: '#eeeeee' } };
  const automatic = profileVariables(profile);
  assert.equal(automatic['--personal-button-text'], '#000000');
  assert.equal(automatic['--on-accent'], '#ffffff');
  assert.equal(automatic['--personal-tile-text'], '#000000');
  const manual = profileVariables({ ...profile, buttonTextColor: '#123456', onAccentColor: '#eeeeee', tiles: { ...profile.tiles, textColor: '#333333' } });
  assert.equal(manual['--personal-button-text'], '#123456');
  assert.equal(manual['--on-accent'], '#eeeeee');
  assert.equal(manual['--personal-tile-text'], '#333333');
});

test('missing and malformed profile fields are safely migrated', () => {
  const p = normalizePersonalization({ theme: 'bad', font: 'unknown', fontSize: Infinity, textColor: 'red;}', chart: { size: 999, colors: { cross: '#f00', pll: '#123456' } }, tiles: { order: ['ao12', 'ao12', 'invalid'], visible: ['ao5', 'ao5', 'invalid'] } });
  assert.equal(p.theme, 'night');
  assert.equal(p.darkMode, true);
  assert.equal(p.font, 'system');
  assert.equal(p.fontSize, 100);
  assert.equal(p.textColor, null);
  assert.equal(p.chart.size, 140);
  assert.equal(p.chart.colors.cross, DEFAULT_PROFILE.chart.colors.cross);
  assert.equal(p.chart.colors.pll, '#123456');
  assert.deepEqual(p.tiles.order, ['ao12', 'Best', 'ao5', 'ao50']);
  assert.deepEqual(p.tiles.visible, ['ao5']);
  assert.deepEqual(normalizePersonalization(null).tiles.visible, [...TILE_IDS]);
});

test('Night is always dark, old themes migrate and color themes retain their mode', () => {
  assert.deepEqual([normalizePersonalization({ theme: 'dark' }).theme, normalizePersonalization({ theme: 'dark' }).darkMode], ['night', true]);
  assert.equal(normalizePersonalization({ theme: 'night', darkMode: false }).darkMode, true);
  assert.equal(normalizePersonalization({ theme: 'light', darkMode: true }).darkMode, false);
  assert.equal(normalizePersonalization({ theme: 'blue' }).darkMode, false);
  assert.equal(normalizePersonalization({ theme: 'blue', darkMode: true }).darkMode, true);
});

test('profile variables link chart colors, outline, size and theme overrides', () => {
  const vars = profileVariables({ chart: { colors: { cross: '#aabbcc' }, showLabels: false, size: 125 }, tiles: { size: 80 }, backgroundColor: '#112233' });
  assert.equal(vars['--stage-cross'], '#aabbcc');
  assert.equal(vars['--personal-chart-label-display'], 'none');
  assert.equal(vars['--personal-chart-size'], '1.25');
  assert.equal(vars['--personal-tile-size'], '0.8');
  assert.equal(vars['--page-bg'], '#112233');
});

test('older profiles keep their settings and receive defaults for new controls', () => {
  const profile = normalizePersonalization({ theme: 'purple', chart: { size: 120 }, tiles: { order: ['ao50', 'Best'] } });
  assert.equal(profile.theme, 'purple');
  assert.equal(profile.chart.size, 120);
  assert.equal(profile.chart.showPercent, false);
  assert.equal(profile.chart.outlineWidth, 14);
  assert.equal(profile.timer.font, 'mono');
  assert.equal(profile.timer.size, 100);
  assert.equal(profile.tiles.colors.Best, null);
  assert.deepEqual(profile.tiles.order, ['ao50', 'Best', 'ao5', 'ao12']);
});

test('new timer, outline and per-tile settings are validated and exposed safely', () => {
  const profile = normalizePersonalization({ timer: { font: 'verdana', size: 150, color: '#123456' }, chart: { showPercent: true, outlineWidth: 9, labelFont: 'mono' }, tiles: { colors: { Best: '#abcdef', ao5: 'red' } }, buttonTextColor: '#112233' });
  const vars = profileVariables(profile);
  assert.equal(profile.timer.size, 130);
  assert.equal(profile.tiles.colors.Best, '#abcdef');
  assert.equal(profile.tiles.colors.ao5, null);
  assert.equal(vars['--personal-timer-size'], '1.3');
  assert.equal(vars['--personal-timer-color'], '#123456');
  assert.equal(vars['--personal-chart-outline-width'], '0.9px');
  assert.equal(vars['--personal-chart-percent-display'], 'block');
  assert.equal(vars['--personal-button-text'], '#112233');
  assert.equal(profileVariables({ chart: { showLabels: false, showPercent: true } })['--personal-chart-percent-display'], 'none');
});

test('theme presets replace appearance overrides but keep tile layout and allow later edits', () => {
  const old = normalizePersonalization({ font: 'mono', textColor: '#123456', surfaceColor: '#abcdef', backgroundMode: 'custom', chart: { size: 125, colors: { f2l: '#111111' } }, tiles: { order: ['ao50', 'Best'], visible: ['ao50'], colors: { Best: '#123456' } } });
  const preset = applyThemePreset(old, 'ocean');
  assert.equal(preset.theme, 'ocean');
  assert.equal(preset.font, 'sans');
  assert.equal(preset.backgroundMode, 'theme');
  assert.equal(preset.textColor, null);
  assert.equal(preset.surfaceColor, null);
  assert.equal(preset.chart.size, 125);
  assert.equal(preset.chart.colors.f2l, '#22a6c1');
  assert.deepEqual(preset.tiles.visible, ['ao50']);
  assert.deepEqual(preset.tiles.order, ['ao50', 'Best', 'ao5', 'ao12']);
  assert.equal(preset.tiles.colors.Best, null);
  assert.equal(old.textColor, '#123456');
  const edited = normalizePersonalization({ ...preset, font: 'serif', surfaceColor: '#332211', fontWeight: 600, letterSpacing: 4 });
  assert.equal(edited.font, 'serif');
  assert.equal(profileVariables(edited)['--surface'], '#332211');
  assert.equal(profileVariables(edited)['--personal-font-weight'], 600);
  assert.equal(profileVariables(edited)['--personal-letter-spacing'], '0.4px');
});

test('legacy profiles preserve their existing uploaded background preference', () => {
  assert.equal(normalizePersonalization({ theme: 'ocean' }).backgroundMode, 'custom');
  assert.equal(normalizePersonalization({ theme: 'ocean' }).backgroundOverlay, 0);
  assert.equal(normalizePersonalization(DEFAULT_PROFILE).backgroundMode, 'theme');
  assert.equal(normalizePersonalization(DEFAULT_PROFILE).backgroundOverlay, 82);
  assert.equal(normalizePersonalization({ backgroundMode: 'custom' }).lastBackgroundMode, 'custom');
  assert.equal(normalizePersonalization({ backgroundMode: 'none', lastBackgroundMode: 'custom' }).lastBackgroundMode, 'custom');
  assert.equal(normalizePersonalization({ backgroundMode: 'none', lastBackgroundMode: 'invalid' }).lastBackgroundMode, 'theme');
  assert.equal(normalizePersonalization({ backgroundMode: 'invalid', backgroundOverlay: -1 }).backgroundMode, 'custom');
  assert.equal(normalizePersonalization({ backgroundOverlay: -1 }).backgroundOverlay, 0);
});
