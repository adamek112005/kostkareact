import { useState } from 'react';

export function useLocalFlag(key, fallback = true) {
  const [value, setValue] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === 'true' || saved === 'false' ? saved === 'true' : fallback;
    } catch { return fallback; }
  });
  function change(next) {
    setValue(next);
    try { localStorage.setItem(key, String(next)); }
    catch { /* The control still works without persistent storage. */ }
  }
  return [value, change];
}
