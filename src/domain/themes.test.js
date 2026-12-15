import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, THEME_GROUPS, NEON_VARIANTS, themeVariables, themePreview } from './themes.js';
import { normalizePersonalization, profileVariables } from './personalization.js';

const luminance = hex => {
  const components = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return .2126 * components[0] + .7152 * components[1] + .0722 * components[2];
};
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + .05) / (lo + .05); };

test('all themes are categorized exactly once and legacy profiles remain valid', () => {
  const listed = THEME_GROUPS.flatMap(group => group.items);
  assert.equal(new Set(listed).size, listed.length);
  assert.deepEqual([...listed].sort(), Object.keys(THEMES).sort());
  assert.equal(normalizePersonalization({ theme: 'dark' }).theme, 'night');
  assert.equal(normalizePersonalization({ theme: 'light', darkMode: true }).darkMode, false);
  assert.equal(normalizePersonalization({ theme: 'blue', darkMode: true }).darkMode, true);
  assert.equal(normalizePersonalization({ theme: 'not-a-theme' }).theme, 'night');
});

test('themes have readable text and buttons, including every neon variant', () => {
  for (const [id, item] of Object.entries(THEMES)) {
    if (item.dark === null) continue;
    assert.ok(contrast(item.text, item.background) >= 4.5, `${id}: page text`);
    assert.ok(contrast(item.text, item.surface) >= 4.5, `${id}: card text`);
    assert.ok(contrast(item.subtle, item.surface) >= 4.5, `${id}: secondary text`);
    if (id !== 'neon') assert.ok(contrast(item.onAccent, item.accent) >= 4.5, `${id}: button text`);
  }
  for (const [name, accent] of Object.entries(NEON_VARIANTS)) assert.ok(contrast(THEMES.neon.onAccent, accent) >= 4.5, `neon ${name}: button text`);
});

test('neon variants persist, change accent and keep user overrides', () => {
  for (const [variant, accent] of Object.entries(NEON_VARIANTS)) {
    const profile = normalizePersonalization({ theme: 'neon', neonVariant: variant, darkMode: false });
    assert.equal(profile.darkMode, true);
    assert.equal(profile.neonVariant, variant);
    assert.equal(themeVariables(profile.theme, profile.neonVariant)['--accent'], accent);
    assert.equal(themeVariables(profile.theme, profile.neonVariant)['--text'], accent);
    assert.equal(themePreview('neon', true, variant)[1], accent);
    assert.ok(contrast(accent, THEMES.neon.surface) >= 4.5, `${variant}: text on cards`);
    assert.ok(themeVariables(profile.theme, profile.neonVariant)['--theme-background'].includes(accent));
    assert.equal(profileVariables({ ...profile, accentColor: '#123456' })['--accent'], '#123456');
    assert.equal(profileVariables({ ...profile, textColor: '#123456' })['--text'], '#123456');
  }
  assert.equal(normalizePersonalization({ theme: 'neon', neonVariant: 'invalid' }).neonVariant, 'pink');
});

test('theme photos are bundled under the application base and can be disabled', () => {
  const ocean = themeVariables('ocean', 'pink', { backgroundMode: 'theme', backgroundOverlay: 82 });
  assert.match(ocean['--theme-background'], /theme-backgrounds\/ocean\.jpg/);
  assert.match(ocean['--theme-background'], /0\.82/);
  assert.equal(themeVariables('ocean', 'pink', { backgroundMode: 'none' })['--theme-background'], undefined);
  assert.equal(themeVariables('ocean', 'pink', { backgroundMode: 'custom' })['--theme-background'], undefined);
  assert.match(themeVariables('sunset', 'pink', { backgroundMode: 'theme' })['--theme-background'], /sunrise\.jpg/);
});
