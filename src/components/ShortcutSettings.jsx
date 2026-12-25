import { useLayoutEffect, useRef, useState } from 'react';
import { assignShortcut, gestures, normalizeShortcuts, shortcutLabels } from '../domain/cubeShortcuts.js';
import { CUBE_FACE_COLORS } from '../domain/cubeColors.js';
import HomeIcon from './HomeIcon.jsx';
import SettingsGroup from './SettingsGroup.jsx';

const icons = {
  reset:'Restart', next:'Arrow', previous:'Arrow', statistics:'Bars',
  resetView:'Cube', simulation:'Play', solves:'List', disconnect:'Bluetooth',
};
const shortNames = { statistics:'Statistics', previous:'Previous', simulation:'Simulation', disconnect:'Disconnect' };

function Swatch({ gesture }) {
  return <i className="shortcut-swatch" aria-hidden="true" style={{ backgroundColor:CUBE_FACE_COLORS[gesture[0]] }} />;
}

function ShortcutPicker({ id, config, close, assign, busy }) {
  const dialog = useRef(null);
  const current = config[id].gesture;
  const [selected, select] = useState(current);
  const owners = new Map(Object.entries(config).filter(([, entry]) => entry.gesture)
    .map(([action, entry]) => [entry.gesture, action]));
  const owner = owners.get(selected);
  const conflict = owner && owner !== id;

  useLayoutEffect(() => {
    const sheet = dialog.current;
    sheet.showModal();
    const initial = sheet.querySelector('[aria-pressed="true"]') || sheet.querySelector('.shortcut-choices button');
    initial?.focus({ preventScroll:true });
    return () => sheet.close();
  }, []);

  return <dialog ref={dialog} className="modal-window shortcut-sheet" role="dialog" aria-modal="true"
    aria-labelledby="shortcut-title" onCancel={close} onClick={event => { if (event.target === dialog.current) close(); }}>
    <div className="shortcut-sheet-body">
      <div className="section-heading">
        <h2 id="shortcut-title">{shortcutLabels[id]}</h2>
        <button type="button" aria-label="Close shortcut picker" onClick={close}><HomeIcon name="Close" /></button>
      </div>
      <div className="shortcut-choice-title">
        <strong>Choose a shortcut</strong>
        {current && <button type="button" aria-pressed={selected === null} onClick={() => select(null)}>None</button>}
      </div>
      <div className="shortcut-choices">
        {gestures.map(gesture => {
          const action = owners.get(gesture);
          return <button type="button" key={gesture} aria-pressed={selected === gesture}
            onClick={() => select(gesture)}>
            <Swatch gesture={gesture} />
            <strong>{gesture}</strong>
            <span>{action ? shortNames[action] || shortcutLabels[action] : 'Available'}</span>
            {selected === gesture && <HomeIcon name="Check" />}
          </button>;
        })}
      </div>
      <div role="status" className="shortcut-feedback">
        {conflict && <p><HomeIcon name="Alert" />{selected} will be removed from {shortcutLabels[owner]}.</p>}
      </div>
      <div className="shortcut-footer">
        <button type="button" onClick={close}>Cancel</button>
        <button type="button" disabled={busy || current === selected} onClick={() => assign(selected)}>
          {selected ? 'Assign ' + selected : current ? 'Remove' : 'Assign'}
        </button>
      </div>
    </div>
  </dialog>;
}

export default function ShortcutSettings({ profile, setShortcuts, saving, backgroundLoading }) {
  const [failed, setFailed] = useState(false);
  const [picker, setPicker] = useState(null);
  const config = profile.shortcuts;
  const busy = saving || backgroundLoading;
  async function save(next) {
    setFailed(false);
    try { setFailed(!await setShortcuts(next)); }
    catch { setFailed(true); }
  }
  const actions = Object.keys(shortcutLabels);
  const assigned = actions.filter(id => config[id].gesture);
  const unassigned = actions.filter(id => !config[id].gesture);

  function group(title, ids) {
    if (!ids.length) return null;
    const key = ids === assigned ? 'assigned' : 'unassigned';
    return <SettingsGroup key={key} id={key} title={title}>
      <div className="settings-group">
        {ids.map(id => {
          const { gesture, enabled } = config[id];
          const label = shortcutLabels[id];
          return <div key={id} className="shortcut-row">
            <HomeIcon name={icons[id]} reverse={id === 'next'} />
            <span>{label}</span>
            <button type="button" className="shortcut-key" disabled={busy} aria-haspopup="dialog"
              aria-label={label + ' shortcut'} aria-description={gesture || 'None'} onClick={() => setPicker(id)}>
              {gesture && <Swatch gesture={gesture} />}{gesture || 'None'}
            </button>
            <label className="settings-toggle-row">
              <input type="checkbox" role="switch" aria-label={label + ' enabled'} disabled={busy || !gesture} checked={enabled}
                onChange={event => save({ ...config, [id]:{ gesture, enabled:event.target.checked } })} />
            </label>
          </div>;
        })}
      </div>
    </SettingsGroup>;
  }

  return <section className="shortcut-settings" aria-label="Cube shortcuts">
    <div className="settings-group shortcut-guide">
      <svg viewBox="0 0 48 44" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
        <path d="M24 2 10 9v15l14 7 14-7V9zM10 9l14 7 14-7M24 16v15M4 30c1 12 39 12 40 0M2 35l2-5 5 2" />
      </svg>
      <div><strong>4 turns in either direction</strong><span>Same face · Within 1.5 s</span></div>
    </div>
    {group(assigned.every(id => config[id].enabled) ? 'Active' : 'Assigned', assigned)}
    {group('Unassigned', unassigned)}
    <p className="shortcut-note">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
        <path d="M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6" />
      </svg>
      U4 confirms within 5 s during scramble. Off while solving.
    </p>
    <button className="shortcut-restore" type="button" disabled={busy} onClick={() => save(normalizeShortcuts())}>
      <HomeIcon name="Restart" />Restore defaults
    </button>
    {failed && <p role="alert">Could not save or sync shortcuts. Please try again.</p>}
    {picker && <ShortcutPicker id={picker} config={config} busy={busy} close={() => setPicker(null)}
      assign={gesture => { setPicker(null); save(assignShortcut(config, picker, gesture)); }} />}
  </section>;
}
