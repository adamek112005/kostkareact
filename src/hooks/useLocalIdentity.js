import { useEffect, useState } from 'react';
import { createAuthStorage } from '../services/authStorage.js';

// Read the previous local identity without starting a Supabase client or
// refreshing a session. This keeps the account's existing local history visible.
export async function readLocalIdentity(storage = createAuthStorage()) {
  const raw = await storage.getItem('sb-zpakjerzqaydyylizbrj-auth-token');
  if (!raw) return null;
  const session = typeof raw === 'string' ? JSON.parse(raw) : raw;
  const user = session?.user ?? session?.currentSession?.user;
  return typeof user?.id === 'string' && user.id ? { id: user.id, user_metadata: user.user_metadata || {} } : null;
}

export function useLocalIdentity() {
  const [state, setState] = useState({ loading: true, user: null, error: '', recovery: false, localOnly: true });
  useEffect(() => {
    let active = true;
    readLocalIdentity().then(user => {
      if (active) setState(previous => ({ ...previous, loading: false, user }));
    }).catch(() => {
      if (active) setState(previous => ({ ...previous, loading: false, error: 'Could not read the previous local account. Its results have not been deleted.' }));
    });
    return () => { active = false; };
  }, []);
  return state;
}
