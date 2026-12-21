import { useState } from 'react';
import { assignShortcut, gestures, normalizeShortcuts, shortcutLabels } from '../domain/cubeShortcuts.js';

export default function ShortcutSettings({ profile, setShortcuts, saving, backgroundLoading }) {
  const [failed, setFailed] = useState(false);
  const config = profile.shortcuts;
  const busy = saving || backgroundLoading;
  async function save(next) {
    setFailed(false);
    try { setFailed(!await setShortcuts(next)); }
    catch { setFailed(true); }
  }
  return <section className="settings-group shortcut-settings" aria-label="Cube shortcuts">
    <h3>Cube shortcuts</h3>
    <p>Turn one face clockwise four times within 1.5 seconds. Use shortcuts on the home screen before starting the scramble.</p>
    {Object.entries(shortcutLabels).map(([id, label]) => {
      const { gesture, enabled } = config[id];
      return <div key={id} className="shortcut-row">
        <span>{label}</span>
        <select aria-label={label + ' shortcut'} value={gesture || ''} disabled={busy}
          onChange={event => save(assignShortcut(config, id, event.target.value || null))}>
          <option value="">None</option>
          {gestures.map(option => <option key={option}>{option}</option>)}
        </select>
        <label className="settings-toggle-row">
          <input type="checkbox" role="switch" aria-label={label + ' enabled'} disabled={busy || !gesture} checked={enabled}
            onChange={event => save({ ...config, [id]:{ gesture, enabled:event.target.checked } })} />
        </label>
      </div>;
    })}
    <p>Selecting a shortcut moves it from its previous action. Choose None to remove it. During a scramble, turn U four times to confirm within 5 seconds. Other moves cancel. Shortcuts stop once the scramble is complete.</p>
    <button type="button" disabled={busy} onClick={() => save(normalizeShortcuts())}>Restore default shortcuts</button>
    {failed && <p role="alert">Could not save or sync shortcuts. Please try again.</p>}
  </section>;
}
