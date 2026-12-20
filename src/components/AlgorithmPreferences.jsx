import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { preferenceKey, withDetectedVariants } from '../domain/algorithmPreferences.js';

const Context = createContext({ preferences: {}, busy: true });
export const useAlgorithmPreferences = () => useContext(Context);

export function AlgorithmProvider({ personalization, solves, active, children }) {
  const { profile: { algorithmPreferences: saved }, setAlgorithms, saving, backgroundLoading } = personalization;
  const [history, report] = useState(null);
  useEffect(() => {
    if (!active || !solves?.length) return;
    let live = true;
    Promise.all([import('../domain/mastery.js'), import('../domain/statisticsCache.js')])
      .then(([{loadMastery},{statisticsCache}]) => loadMastery(solves, statisticsCache))
      .then(counts => { if (live) report({solves,counts}); })
      .catch(() => { /* Keep manual preferences available offline. */ });
    return () => { live = false; };
  }, [solves, active]);
  const detected = history && history.solves === solves ? history.counts.autoUsed : null;
  const preferences = useMemo(() => withDetectedVariants(saved, detected), [saved, detected]);
  const value = useMemo(() => ({ preferences, report, save: setAlgorithms, busy: saving || backgroundLoading }),
    [preferences, setAlgorithms, saving, backgroundLoading]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function VariantControls({ set, item, alg, index }) {
  const { preferences, save, busy } = useAlgorithmPreferences();
  const [failed, setFailed] = useState(false);
  const key = preferenceKey(set, item.id, alg);
  const entry = preferences[key];
  const name = set + ' ' + item.id + ', variant ' + (index + 1);
  async function change(patch) {
    setFailed(false);
    try { setFailed(!await save({ ...preferences, [key]: { ...entry, ...patch } })); }
    catch { setFailed(true); }
  }
  return <div className="variant-controls">
    <label className="settings-toggle-row">
      <span>In use{entry?.automatic && <small>Auto-detected</small>}</span>
      <input type="checkbox" role="switch" checked={!!entry?.used} disabled={busy}
        aria-label={'In use for ' + name} onChange={event => change({ used: event.target.checked, automatic:false, excluded:!event.target.checked })} />
    </label>
    {failed && <small role="alert">Could not save or sync. Check your profile and try again.</small>}
  </div>;
}
