import { useState } from 'react';

export default function AccountRecovery({ auth }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (password !== confirmation) { setMessage('The new passwords do not match.'); return; }
    setBusy(true); setMessage('');
    try { await auth.updateRecoveredPassword(password); setPassword(''); setConfirmation(''); }
    catch (error) { setMessage(error?.message || 'Could not change your password.'); }
    finally { setBusy(false); }
  }
  return <form className="account-panel" onSubmit={submit}>
    <p>Choose a new password for your account.</p>
    <label className="account-field">New password<input type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} minLength={8} required /></label>
    <label className="account-field">Confirm new password<input type="password" autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} minLength={8} required /></label>
    {message && <p role="alert">{message}</p>}
    <button type="submit" disabled={busy}>Save new password</button>
  </form>;
}
