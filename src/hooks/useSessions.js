import { useMemo, useEffect, useState, useCallback } from 'react';
import { catalog, groupHistory } from '../domain/sessions.js';

const empty = [];
function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

export function useSessions(user, solves, move) {
  const key = 'cubert.sessions.v1.' + (user || 'guest');
  const [snapshot,setSnapshot] = useState(() => ({key, data:read(key)}));
  useEffect(() => {
    const refresh = e => { if (!e || e.key === key) setSnapshot({key,data:read(key)}); };
    refresh();
    window.addEventListener('storage',refresh);
    return () => window.removeEventListener('storage',refresh);
  },[key]);
  const groups = useMemo(() => groupHistory(solves),[solves]);
  const {list,activeId} = useMemo(() => catalog(snapshot.key===key ? snapshot.data : read(key),solves),[key,snapshot,solves]);
  const rows = useCallback(id => id==='all' ? solves : groups.get(id)?.rows || empty,[solves,groups]);
  function save(next,id=activeId) {
    const data = catalog({list:next,activeId:id});
    try { localStorage.setItem(key,JSON.stringify(data)); }
    catch { throw new Error('Could not save your session settings. Check device storage.'); }
    setSnapshot({key,data});
  }
  return { list, activeId, active:list.find(s=>s.id===activeId), groups, rows, save, move,
    restore(items) {
      if (!Array.isArray(items)) return;
      const known = new Set(list.map(s=>s.id));
      save([...list,...items.filter(s=>!known.has(s?.id))]);
    },
  };
}
