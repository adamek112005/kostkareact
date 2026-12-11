import { useState } from 'react';
import AccountProfile from './AccountProfile.jsx';
import AccountRecovery from './AccountRecovery.jsx';

export default function AccountPanel({ auth, syncStatus, onSync, onGuest }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState('signin');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      if (mode === 'recover') {
        await auth.requestPasswordReset(email.trim());
        setMessage('If this email has an account, check your inbox for a password reset link.');
      } else if (mode === 'signup') {
        const signedIn = await auth.signUp(email.trim(), password);
        if (!signedIn) setMessage('Check your email to confirm your account, then sign in.');
      } else await auth.signIn(email.trim(), password);
      setPassword('');
    } catch (error) { setMessage(error?.message || 'Could not connect to your account.'); }
    finally { setBusy(false); }
  }
  async function signOut() {
    if (syncStatus !== 'synced' && !window.confirm('Some changes may still be waiting to sync. They will remain on this device until you sign in again. Sign out?')) return;
    setBusy(true); setMessage('');
    try { await auth.signOut(); } catch (error) { setMessage(error?.message || 'Could not sign out.'); }
    finally { setBusy(false); }
  }
  if (auth.loading) return <p>Loading account…</p>;
  if (auth.recovery && auth.user) return <AccountRecovery auth={auth} />;
  if (auth.user) return <div className="account-panel">
    <p>Signed in as <strong>{auth.user.user_metadata?.nickname || auth.user.email}</strong>{auth.user.user_metadata?.nickname ? ` (${auth.user.email})` : ''}</p>
    <p>Cloud: {({ synced: 'Up to date', syncing: 'Syncing…', pending: 'Changes waiting to sync', error: 'Waiting for connection; changes remain on this device' })[syncStatus] || 'Preparing…'}</p>
    <p>This device's local history is copied to the first account used here. The original stays on this device.</p>
    {message && <p role="alert">{message}</p>}
    <div className="csv-actions"><button disabled={busy || syncStatus === 'syncing'} onClick={() => { void onSync().catch(() => setMessage('Could not sync. Your results remain on this device.')); }}>Sync now</button><button disabled={busy} onClick={signOut}>Sign out &amp; continue as guest</button></div>
    <AccountProfile key={auth.user.id} auth={auth} onDeleted={setMessage} />
  </div>;
  return <form className="account-panel" onSubmit={submit}>
    <p>Sign in to sync results between devices. The first account on this device receives a copy of the local history.</p>
    <label className="account-field">Email<input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required /></label>
    {mode !== 'recover' && <label className="account-field">Password<input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={event => setPassword(event.target.value)} minLength={6} required /></label>}
    {message && <p role="status">{message}</p>}
    <div className="csv-actions"><button type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'recover' ? 'Send reset link' : 'Create account'}</button><button type="button" disabled={busy} onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setMessage(''); }}>{mode === 'signin' ? 'Create account' : 'I already have an account'}</button>{mode === 'signin' && <button type="button" disabled={busy} onClick={() => { setMode('recover'); setPassword(''); setMessage(''); }}>Forgot password?</button>}</div>
    <button type="button" disabled={busy} onClick={async () => { setBusy(true); setMessage(''); try { await auth.signInGoogle(); } catch (error) { setMessage(error?.message || 'Google sign-in is unavailable.'); setBusy(false); } }}>Continue with Google</button>
    <button type="button" disabled={busy} onClick={onGuest}>Continue as guest</button>
    <p>Guest results are saved only in this browser on this device.</p>
  </form>;
}
