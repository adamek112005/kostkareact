import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROFILE, normalizePersonalization, profileVariables, TILE_IDS } from './personalization.js';

test('missing and malformed profile fields are safely migrated', () => {
  const p = normalizePersonalization({ theme: 'bad', font: 'unknown', fontSize: Infinity, textColor: 'red;}', chart: { size: 999, colors: { cross: '#f00', pll: '#123456' } }, tiles: { order: ['ao12', 'ao12', 'invalid'], visible: ['ao5', 'ao5', 'invalid'] } });
  assert.equal(p.theme, 'dark');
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

test('profile variables link chart colors, outline, size and theme overrides', () => {
  const vars = profileVariables({ chart: { colors: { cross: '#aabbcc' }, showLabels: false, size: 125 }, tiles: { size: 80 }, backgroundColor: '#112233' });
  assert.equal(vars['--stage-cross'], '#aabbcc');
  assert.equal(vars['--personal-chart-label-display'], 'none');
  assert.equal(vars['--personal-chart-size'], '1.25');
  assert.equal(vars['--personal-tile-size'], '0.8');
  assert.equal(vars['--page-bg'], '#112233');
});
