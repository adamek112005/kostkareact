import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../services/supabaseClient.js';

export function useCloudAuth() {
  const [state, setState] = useState({ loading: true, user: null, error: '' });
  useEffect(() => {
    let active = true;
    let changed = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      changed = true;
      if (active) setState({ loading: false, user: session?.user || null, error: '' });
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (active && !changed) setState({ loading: false, user: data.session?.user || null, error: error?.message || '' });
    }).catch(error => { if (active && !changed) setState({ loading: false, user: null, error: error.message }); });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);
  const signIn = useCallback(async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);
  const signUp = useCallback(async (email, password) => {
    const redirect = new URL(import.meta.env.BASE_URL, window.location.origin).href;
    const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
    if (error) throw error;
    return Boolean(data.session);
  }, []);
  const signOut = useCallback(async () => { const { error } = await supabase.auth.signOut(); if (error) throw error; }, []);
  return { ...state, signIn, signUp, signOut };
}
