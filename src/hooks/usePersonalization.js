import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_PROFILE, normalizePersonalization, profileVariables } from '../domain/personalization.js';

const keyFor = owner => `cube_personalization_v1:${owner}`;
function readLocal(owner) {
  try { const value = JSON.parse(localStorage.getItem(keyFor(owner))); return value && typeof value === 'object' && value.profile ? value : null; }
  catch { return null; }
}
function writeLocal(owner, profile, dirty) {
  try { localStorage.setItem(keyFor(owner), JSON.stringify({ profile, dirty })); return true; }
  catch { return false; }
}
function legacyProfile() {
  try { return normalizePersonalization({ theme: localStorage.getItem('cube_dark_default_v1') === '1' ? localStorage.getItem('gan_react_theme') : 'dark', customColor: localStorage.getItem('gan_react_custom_color') }); }
  catch { return normalizePersonalization(DEFAULT_PROFILE); }
}

export function usePersonalization(auth) {
  const owner = auth.user?.id || 'guest';
  const [saved, setSaved] = useState(() => normalizePersonalization(readLocal('guest')?.profile || legacyProfile()));
  const [draft, setDraft] = useState(saved);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const currentOwner = useRef(null);
  useEffect(() => {
    if (auth.loading || currentOwner.current === owner) return;
    currentOwner.current = owner;
    const local = readLocal(owner);
    const remote = auth.user?.user_metadata?.cube_personalization;
    const value = normalizePersonalization(local?.dirty ? local.profile : remote || local?.profile || readLocal('guest')?.profile || legacyProfile());
    setSaved(value); setDraft(value); setEditing(false);
    setMessage(local?.dirty ? 'Saved on this device. Save again to sync this profile.' : '');
    if (!local?.dirty) writeLocal(owner, value, false);
  }, [auth.loading, owner, auth.user]);

  const active = editing ? draft : saved;
  useEffect(() => {
    const root = document.documentElement;
    const vars = profileVariables(active);
    root.dataset.theme = active.theme;
    root.style.setProperty('--custom-color', active.customColor);
    for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value);
    return () => { for (const key of Object.keys(vars)) root.style.removeProperty(key); root.style.removeProperty('--custom-color'); };
  }, [active]);
  const begin = useCallback(() => { setDraft(saved); setEditing(true); }, [saved]);
  const cancel = useCallback(() => { setDraft(saved); setEditing(false); }, [saved]);
  const update = useCallback(change => setDraft(value => normalizePersonalization(typeof change === 'function' ? change(value) : change)), []);
  const reset = useCallback(() => setDraft(normalizePersonalization(DEFAULT_PROFILE)), []);
  const save = useCallback(async () => {
    const value = normalizePersonalization(draft), userId = auth.user?.id;
    setSaving(true); setMessage('');
    const localOk = writeLocal(owner, value, Boolean(userId));
    setSaved(value);
    if (!userId) {
      setMessage(localOk ? 'Saved on this device.' : 'Could not save on this device.');
      setSaving(false);
      return;
    }
    try {
      await auth.updatePersonalization(value);
      if (currentOwner.current !== owner) return;
      writeLocal(owner, value, false);
      setMessage('Saved and synced to your account.');
    } catch {
      if (currentOwner.current === owner) setMessage(localOk ? 'Saved on this device; sync failed. Save again when online.' : 'Could not save or sync the profile.');
    } finally { setSaving(false); }
  }, [draft, owner, auth.user?.id, auth.updatePersonalization]);
  return { profile: active, draft, update, begin, cancel, reset, save, saving, message };
}
