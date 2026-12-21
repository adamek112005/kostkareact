import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_PROFILE, normalizePersonalization, profileVariables } from '../domain/personalization.js';
import { createPersonalizationBackgroundStore, validateBackgroundImage } from '../services/personalizationBackground.js';

const keyFor = owner => `cube_personalization_v1:${owner}`;
function readLocal(owner) {
  try { const value = JSON.parse(localStorage.getItem(keyFor(owner))); return value && typeof value === 'object' && value.profile ? value : null; }
  catch { return null; }
}
function writeLocal(owner, profile, dirty) {
  try { localStorage.setItem(keyFor(owner), JSON.stringify({ profile, dirty })); return true; }
  catch { return false; }
}
function loadProfile(raw) {
  if (raw?.cubeTexture != null) return normalizePersonalization(raw);
  let texture;
  try { texture = localStorage.getItem('gan_cube_texture'); } catch { /* Optional pre-profile preference. */ }
  return normalizePersonalization({ ...(raw || legacyProfile()), cubeTexture:texture });
}
function legacyProfile() {
  try {
    const hasLegacyTheme = localStorage.getItem('cube_dark_default_v1') === '1';
    const customColor = localStorage.getItem('gan_react_custom_color');
    if (!hasLegacyTheme && !customColor) return normalizePersonalization(DEFAULT_PROFILE);
    return normalizePersonalization({ theme: hasLegacyTheme ? localStorage.getItem('gan_react_theme') : 'dark', customColor });
  }
  catch { return normalizePersonalization(DEFAULT_PROFILE); }
}

export function usePersonalization(auth) {
  const owner = auth.user?.id || 'guest';
  const [saved, setSaved] = useState(() => loadProfile(readLocal('guest')?.profile));
  const [draft, setDraft] = useState(saved);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [needsSync, setNeedsSync] = useState(false);
  const [savedBackground, setSavedBackground] = useState(null);
  const [draftBackground, setDraftBackground] = useState(null);
  const [backgroundLoading, setBackgroundLoading] = useState(true);
  const [backgroundAvailable, setBackgroundAvailable] = useState(true);
  const [backgroundError, setBackgroundError] = useState('');
  const backgroundStore = useRef(null);
  if (!backgroundStore.current) backgroundStore.current = createPersonalizationBackgroundStore();
  const currentOwner = useRef(null);
  useEffect(() => {
    if (auth.loading || currentOwner.current === owner) return;
    currentOwner.current = owner;
    setSavedBackground(null); setDraftBackground(null); setBackgroundLoading(true); setBackgroundError('');
    let active = true;
    backgroundStore.current.read(owner).then(image => {
      if (!active) return;
      setSavedBackground(image); setDraftBackground(image); setBackgroundAvailable(true);
    }).catch(() => { if (active) setBackgroundAvailable(false); }).finally(() => { if (active) setBackgroundLoading(false); });
    const local = readLocal(owner);
    const remote = auth.user?.user_metadata?.cube_personalization;
    const value = loadProfile(auth.localOnly ? local?.profile || remote || readLocal('guest')?.profile : local?.dirty ? local.profile : remote || local?.profile || readLocal('guest')?.profile);
    setSaved(value); setDraft(value); setEditing(false);
    setNeedsSync(Boolean(!auth.localOnly && auth.user && local?.dirty));
    setMessage(local?.dirty && !auth.localOnly ? 'Saved on this device. Save again to sync this profile.' : '');
    if (!local?.dirty) writeLocal(owner, value, false);
    return () => { active = false; if (currentOwner.current === owner) currentOwner.current = null; };
  }, [auth.loading, auth.localOnly, owner]);

  const active = editing ? draft : saved;
  useEffect(() => {
    const root = document.documentElement;
    const vars = profileVariables(active);
    root.dataset.theme = active.theme;
    root.dataset.dark = String(active.darkMode);
    root.style.setProperty('--custom-color', active.customColor);
    for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value);
    return () => { for (const key of Object.keys(vars)) root.style.removeProperty(key); root.style.removeProperty('--custom-color'); };
  }, [active]);
  const activeBackground = editing ? draftBackground : savedBackground;
  useEffect(() => {
    if (active.backgroundMode !== 'custom' || !activeBackground || !globalThis.URL?.createObjectURL) return undefined;
    const url = URL.createObjectURL(activeBackground);
    const color = active.darkMode ? '0, 0, 0' : '255, 255, 255';
    const opacity = active.backgroundOverlay / 100;
    document.documentElement.style.setProperty('--personal-background-image', `linear-gradient(rgba(${color}, ${opacity}), rgba(${color}, ${opacity})), url("${url}")`);
    return () => { document.documentElement.style.removeProperty('--personal-background-image'); URL.revokeObjectURL(url); };
  }, [activeBackground, active.backgroundMode, active.backgroundOverlay, active.darkMode]);
  const begin = useCallback(() => { setDraft(saved); setDraftBackground(savedBackground); setBackgroundError(''); setEditing(true); }, [saved, savedBackground]);
  const cancel = useCallback(() => { setDraft(saved); setDraftBackground(savedBackground); setBackgroundError(''); setEditing(false); }, [saved, savedBackground]);
  const update = useCallback(change => setDraft(value => normalizePersonalization(typeof change === 'function' ? change(value) : change)), []);
  const chooseBackground = useCallback(file => {
    try { if (!backgroundAvailable) throw new Error('Image storage is unavailable on this device.'); setDraftBackground(validateBackgroundImage(file)); setDraft(value => normalizePersonalization({ ...value, backgroundMode: 'custom', lastBackgroundMode: 'custom' })); setBackgroundError(''); }
    catch (error) { setBackgroundError(error.message || 'Could not use that image.'); }
  }, [backgroundAvailable]);
  const clearBackground = useCallback(() => { setDraftBackground(null); setDraft(value => normalizePersonalization({ ...value, backgroundMode: value.backgroundMode === 'custom' ? 'theme' : value.backgroundMode, lastBackgroundMode: 'theme' })); setBackgroundError(''); }, []);
  const reset = useCallback(() => { setDraft(current => normalizePersonalization({ ...DEFAULT_PROFILE, shortcuts: current.shortcuts, algorithmPreferences: current.algorithmPreferences })); setDraftBackground(null); setBackgroundError(''); }, []);
  const save = useCallback(async (finishEditing = false, profile = draft) => {
    if (backgroundLoading) return;
    const value = normalizePersonalization(profile), userId = auth.user?.id;
    setSaving(true); setMessage('');
    if (draftBackground !== savedBackground) {
      try { await backgroundStore.current.write(owner, draftBackground); }
      catch { if (currentOwner.current === owner) setBackgroundError('Could not save the background on this device. Your other changes are still available to retry.'); setSaving(false); return; }
      if (currentOwner.current !== owner) { setSaving(false); return; }
      setSavedBackground(draftBackground); setBackgroundError('');
    }
    const localOk = writeLocal(owner, value, Boolean(userId));
    if (localOk) setSaved(value);
    if (!userId || auth.localOnly) {
      setNeedsSync(!localOk);
      setMessage(localOk ? 'Saved on this device.' : 'Could not save on this device.');
      setSaving(false);
      if (localOk && finishEditing) setEditing(false);
      return localOk;
    }
    setNeedsSync(true);
    try {
      await auth.updatePersonalization(value);
      if (currentOwner.current !== owner) return;
      writeLocal(owner, value, false);
      setNeedsSync(false);
      setSaved(value);
      setMessage('Saved and synced to your account.');
      if (finishEditing) setEditing(false);
      return true;
    } catch {
      if (currentOwner.current === owner) setMessage(localOk ? 'Saved on this device; sync failed. Save again when online.' : 'Could not save or sync the profile.');
    } finally { setSaving(false); }
  }, [draft, draftBackground, savedBackground, backgroundLoading, owner, auth.user?.id, auth.updatePersonalization, auth.localOnly]);
  // General settings commit immediately. Home editing uses the cancellable draft.
  const setCubeTexture = useCallback(cubeTexture => {
    if (editing || saving || backgroundLoading) return;
    const next = normalizePersonalization({ ...saved, cubeTexture });
    setDraft(next);
    return save(false, next);
  }, [editing, saving, backgroundLoading, saved, save]);
  const setShortcuts = useCallback(async shortcuts => {
    if (editing || saving || backgroundLoading) return false;
    const next = normalizePersonalization({ ...saved, shortcuts });
    const ok = await save(false, next);
    if (currentOwner.current === owner && ok) setDraft(next);
    return ok;
  }, [editing, saving, backgroundLoading, owner, saved, save]);
  const setAlgorithms = useCallback(async algorithmPreferences => {
    if (editing || saving || backgroundLoading) return false;
    const next = normalizePersonalization({ ...saved, algorithmPreferences });
    const ok = await save(false, next);
    if (currentOwner.current === owner && ok) setDraft(next);
    return ok;
  }, [editing, saving, backgroundLoading, owner, saved, save]);
  return { hasActiveBackground: Boolean(activeBackground), profile: active, draft, setShortcuts, setAlgorithms, setCubeTexture, hasBackground: Boolean(draftBackground), backgroundLoading, backgroundAvailable, backgroundError, chooseBackground, clearBackground,
    hasChanges: JSON.stringify(draft) !== JSON.stringify(saved) || draftBackground !== savedBackground, needsSync, isAccount: Boolean(auth.user), update, begin, cancel, reset, save, saving, message };
}
