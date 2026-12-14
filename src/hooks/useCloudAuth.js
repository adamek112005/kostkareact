import { useCallback, useEffect, useState } from 'react';
import { assertGoogleEnabled, supabase } from '../services/supabaseClient.js';
import { createAccountActions } from '../services/accountActions.js';

const accountActions = createAccountActions(supabase);
const appUrl = () => new URL(import.meta.env.BASE_URL, window.location.origin).href;

export function useCloudAuth() {
  const [state, setState] = useState({ loading: true, user: null, error: '', recovery: false });
  useEffect(() => {
    let active = true;
    let changed = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      changed = true;
      if (active) setState(previous => ({ loading: false, user: session?.user || null, error: '', recovery: event === 'PASSWORD_RECOVERY' ? true : event === 'SIGNED_OUT' ? false : previous.recovery }));
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (active && !changed) setState(previous => ({ ...previous, loading: false, user: data.session?.user || null, error: error?.message || '' }));
    }).catch(error => { if (active && !changed) setState(previous => ({ ...previous, loading: false, user: null, error: error.message })); });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);
  const signIn = useCallback(async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);
  const signUp = useCallback(async (email, password) => {
    const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: appUrl() } });
    if (error) throw error;
    return Boolean(data.session);
  }, []);
  const signOut = useCallback(async () => { const { error } = await supabase.auth.signOut({ scope: 'local' }); if (error) throw error; }, []);
  const signInGoogle = useCallback(async () => { await assertGoogleEnabled(); await accountActions.signInGoogle(appUrl()); }, []);
  const updateNickname = useCallback(nickname => accountActions.updateNickname(nickname), []);
  const updatePersonalization = useCallback(async profile => {
    const { error } = await supabase.auth.updateUser({ data: { cube_personalization: profile } });
    if (error) throw error;
  }, []);
  const updatePassword = useCallback((oldPassword, newPassword, nonce) => accountActions.updatePassword(state.user, oldPassword, newPassword, nonce), [state.user]);
  const requestReauthentication = useCallback(() => accountActions.requestReauthentication(), []);
  const deleteAccount = useCallback(password => accountActions.deleteAccount(state.user, password), [state.user]);
  const requestPasswordReset = useCallback(email => accountActions.requestPasswordReset(email, appUrl()), []);
  const updateRecoveredPassword = useCallback(async password => {
    await accountActions.updateRecoveredPassword(password);
    setState(previous => ({ ...previous, recovery: false }));
  }, []);
  return { ...state, signIn, signUp, signOut, signInGoogle, updateNickname, updatePersonalization, updatePassword, requestReauthentication, deleteAccount, requestPasswordReset, updateRecoveredPassword };
}
