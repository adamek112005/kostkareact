import { CUBE_TEXTURES } from '../domain/personalization.js';
import ShortcutSettings from './ShortcutSettings.jsx';
import SettingsGroup from './SettingsGroup.jsx';
import { lazy, Suspense, useState } from 'react';
import { SOLVED_FACELETS } from '../domain/cubeEngine.js';

const Cube3D = lazy(() => import('./Cube3D.jsx'));
const noMoves = () => () => {};

function Icon({ name }) {
  const paths = {
    cube: <><path d="m12 2 9 5v10l-9 5-9-5V7z"/><path d="m3 7 9 5 9-5M12 12v10"/></>,
    timer: <><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6M12 2v3M18.5 5.5l1-1"/></>,
    scramble: <path d="M3 6h3c4 0 6 12 10 12h5m-4-4 4 4-4 4M3 18h3c4 0 6-12 10-12h5m-4-4 4 4-4 4" />,
    diagnostics: <><path d="M2 9a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/></>,
    chevron: <path d="m9 5 7 7-7 7" />,
  };
  return <svg className={`settings-icon settings-icon-${name}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export function CubertIcon() {
  return <div className="settings-cubert" aria-hidden="true"><div className="settings-cubert-model"><Suspense fallback={null}><Cube3D facelets={SOLVED_FACELETS} subscribeMoves={noMoves} texture="cubert" interactive={false} /></Suspense></div></div>;
}

export default function GeneralSettings({
  cubertFace, setCubertFace,
  personalization, cubeView, setCubeView, cubeTexture, setCubeTexture, textureBusy, cubertMouthAnimations, setCubertMouthAnimations, hideTime, setHideTime,
  hideSimulation, setHideSimulation, inspectionEnabled, setInspectionEnabled, scrambleSettings, setScrambleSettings, onManageCubes, onDiagnostics,
}) {
  const [shortcuts, setShortcuts] = useState(false);
  return <div className="general-settings">
    <div className="settings-tabs" role="group" aria-label="Settings section">
      <button type="button" aria-pressed={!shortcuts} onClick={() => setShortcuts(false)}>General</button>
      <button type="button" aria-pressed={shortcuts} onClick={() => setShortcuts(true)}>Shortcuts</button>
    </div>
    {shortcuts ? <ShortcutSettings {...personalization} /> : <>
    <SettingsGroup id="cube" title="Cube" icon={<Icon name="cube" />} preview={<CubertIcon />}>
      <div className="settings-simulation" role="radiogroup" aria-labelledby="settings-simulation-label"><span id="settings-simulation-label">Simulation</span><div className="settings-segmented">{['Off', '2D', '3D'].map(option => <label key={option}><input type="radio" name="cube-simulation" value={option} checked={cubeView === option} onChange={() => setCubeView(option)} /><span>{option === 'Off' ? 'Target' : option}</span></label>)}</div></div>
      <label className="settings-select-row"><span>3D texture</span><select disabled={textureBusy} value={cubeTexture} onChange={event => setCubeTexture(event.target.value)}>{Object.entries(CUBE_TEXTURES).map(([key,title]) => <option key={key} value={key}>{title}</option>)}</select></label>
      {cubeTexture === 'cubert' && <>
      <label className="settings-toggle-row">
        <span>Show Cubert face</span>
        <input type="checkbox" role="switch" checked={cubertFace}
          onChange={event => setCubertFace(event.target.checked)} />
      </label>
      <label className="settings-toggle-row">
        <span>Cubert mouth animations</span>
        <input type="checkbox" role="switch" disabled={!cubertFace} checked={cubertFace && cubertMouthAnimations}
          onChange={event => setCubertMouthAnimations(event.target.checked)} />
      </label>
      </>}
    </SettingsGroup>
    <SettingsGroup id="timer" title="Timer" icon={<Icon name="timer" />}>
      <label className="settings-toggle-row"><span>Hide time</span><input type="checkbox" role="switch" checked={hideTime} onChange={event => setHideTime(event.target.checked)} /></label>
      <label className="settings-toggle-row"><span>Hide simulation while solving</span><input type="checkbox" role="switch" checked={hideSimulation} onChange={event => setHideSimulation(event.target.checked)} /></label>
      <label className="settings-toggle-row"><span>15-second inspection</span><input type="checkbox" role="switch" checked={inspectionEnabled} onChange={event => setInspectionEnabled(event.target.checked)} /></label>
    </SettingsGroup>
    <SettingsGroup id="scramble" title="Scramble" icon={<Icon name="scramble" />}>
      <label className="settings-toggle-row">
        <span>Disappearing moves</span>
        <input type="checkbox" role="switch" checked={scrambleSettings.disappearingMoves}
          onChange={({ target: { checked } }) => setScrambleSettings(settings => ({ ...settings, disappearingMoves: checked }))} />
      </label>
      <label className="settings-toggle-row">
        <span>Falling moves</span>
        <input type="checkbox" role="switch" checked={scrambleSettings.fallingMoves} disabled={!scrambleSettings.disappearingMoves}
          onChange={({ target: { checked } }) => setScrambleSettings(settings => ({ ...settings, fallingMoves: checked }))} />
      </label>
      <label className="settings-toggle-row">
        <span>Colorful moves</span>
        <input type="checkbox" role="switch" checked={scrambleSettings.colorfulMoves}
          onChange={({ target: { checked } }) => setScrambleSettings(settings => ({ ...settings, colorfulMoves: checked }))} />
      </label>
    </SettingsGroup>
    <div className="settings-links"><button type="button" onClick={onManageCubes}><Icon name="cube" /><span>Manage cubes</span><Icon name="chevron" /></button><button type="button" onClick={onDiagnostics}><Icon name="diagnostics" /><span>Connection diagnostics</span><Icon name="chevron" /></button></div>
    </>}
  </div>;
}
