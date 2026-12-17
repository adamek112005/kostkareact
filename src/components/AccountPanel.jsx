import { useState } from 'react';
import AccountProfile from './AccountProfile.jsx';
import AccountRecovery from './AccountRecovery.jsx';

export default function AccountPanel({ auth, syncStatus, onSync, onGuest, devices = [], outgoingTransfers = [], transferMessage = '', transferWarnings = [], onSend, onCancelTransfer, onClearWarnings }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState('signin');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedDevices, setSelectedDevices] = useState([]);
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
    if (syncStatus === 'syncing' && !window.confirm('A transfer check is in progress. Your results will remain on this device. Sign out?')) return;
    setBusy(true); setMessage('');
    try { await auth.signOut(); } catch (error) { setMessage(error?.message || 'Could not sign out.'); }
    finally { setBusy(false); }
  }
  if (auth.loading) return <p>Loading account…</p>;
  if (auth.localOnly) return <div className="account-panel"><p>Account sign-in and transfers are temporarily unavailable. Results and settings are stored on this device.</p><p>Results that exist only in the cloud are not available until the connection is restored. Export a JSON backup from Statistics to keep a copy of local results.</p><button type="button" onClick={onGuest}>Close</button></div>;
  if (auth.recovery && auth.user) return <AccountRecovery auth={auth} />;
  if (auth.user) return <div className="account-panel">
    <p>Signed in as <strong>{auth.user.user_metadata?.nickname || auth.user.email}</strong>{auth.user.user_metadata?.nickname ? ` (${auth.user.email})` : ''}</p>
    <p>Results are stored on this device. They are sent only when you choose other devices below.</p>
    <p>Transfers: {({ synced: 'Ready to receive', syncing: 'Checking…', pending: 'Preparing…', local: 'Stored on this device', error: 'Unavailable; results remain on this device' })[syncStatus] || 'Preparing…'}</p>
    <p>Sign in on each receiving device first. A transfer remains in the cloud until all selected devices save it. Existing cloud results included in the transfer are removed only after all selected devices confirm receipt.</p>
    <p>Keep a JSON backup: local results cannot be recovered from the cloud after the transfer is removed.</p>
    {message && <p role="alert">{message}</p>}
    {transferMessage && <p role="status">{transferMessage}</p>}
    {transferWarnings.length > 0 && <div role="alert" className="transfer-conflicts"><strong>Some results need review</strong><p>Local edits were kept. Conflicting incoming results were saved as separate copies; conflicting deletions were not applied.</p><ul>{transferWarnings.slice(0, 10).map((warning, index) => <li key={`${warning.id}-${index}`}>Result {warning.id}: {warning.reason === 'deletion' ? 'deletion not applied' : 'incoming version saved as a copy'}</li>)}</ul>{transferWarnings.length > 10 && <p>And {transferWarnings.length - 10} more.</p>}<button type="button" onClick={() => { void onClearWarnings().catch(() => setMessage('Could not clear the notice.')); }}>Dismiss notice</button></div>}
    <fieldset className="transfer-devices"><legend>Send to devices</legend>
      {devices.length ? devices.map(device => <label key={device.device_id}><input type="checkbox" checked={selectedDevices.includes(device.device_id)} onChange={event => setSelectedDevices(previous => event.target.checked ? [...previous, device.device_id] : previous.filter(id => id !== device.device_id))} /> {device.name}</label>) : <p>No other devices found. Sign in on the receiving device and check again.</p>}
    </fieldset>
    <div className="csv-actions"><button disabled={busy || !selectedDevices.some(id => devices.some(device => device.device_id === id))} onClick={async () => { setBusy(true); setMessage(''); try { await onSend(selectedDevices.filter(id => devices.some(device => device.device_id === id))); } catch (error) { setMessage(error?.message || 'Could not send. Your results remain on this device.'); } finally { setBusy(false); } }}>Send to selected devices</button><button disabled={busy || syncStatus === 'syncing'} onClick={() => { setMessage(''); void onSync().catch(() => setMessage('Could not check transfers. Your results remain on this device.')); }}>Check for transfers</button><button disabled={busy} onClick={signOut}>Sign out &amp; continue as guest</button></div>
    {outgoingTransfers.length > 0 && <div className="transfer-devices"><strong>Outgoing transfers</strong>{outgoingTransfers.map(transfer => <div key={transfer.id}><span>{transfer.status === 'preparing' ? 'Transfer is incomplete or still being prepared. ' : `${transfer.waiting} of ${transfer.total} devices still need to receive this transfer. `}</span><button type="button" disabled={busy} onClick={async () => { setBusy(true); setMessage(''); try { await onCancelTransfer(transfer.id); } catch (error) { setMessage(error?.message || 'Could not cancel this transfer.'); } finally { setBusy(false); } }}>Cancel transfer</button></div>)}</div>}
    <AccountProfile key={auth.user.id} auth={auth} onDeleted={setMessage} />
  </div>;
  return <form className="account-panel" onSubmit={submit}>
    <p>Sign in to send local results to your other devices. The first account on this device receives a copy of the local history.</p>
    <label className="account-field">Email<input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required /></label>
    {mode !== 'recover' && <label className="account-field">Password<input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={event => setPassword(event.target.value)} minLength={6} required /></label>}
    {message && <p role="status">{message}</p>}
    <div className="csv-actions"><button type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'recover' ? 'Send reset link' : 'Create account'}</button><button type="button" disabled={busy} onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setMessage(''); }}>{mode === 'signin' ? 'Create account' : 'I already have an account'}</button>{mode === 'signin' && <button type="button" disabled={busy} onClick={() => { setMode('recover'); setPassword(''); setMessage(''); }}>Forgot password?</button>}</div>
    <button type="button" disabled={busy} onClick={async () => { setBusy(true); setMessage(''); try { await auth.signInGoogle(); } catch (error) { setMessage(error?.message || 'Google sign-in is unavailable.'); setBusy(false); } }}>Continue with Google</button>
    <button type="button" disabled={busy} onClick={onGuest}>Continue as guest</button>
    <p>Guest results are saved only in this browser on this device.</p>
  </form>;
}
