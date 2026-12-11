import { useState } from 'react';
import { hasPasswordIdentity } from '../services/accountActions.js';

export default function AccountProfile({ auth, onDeleted }) {
  const [nickname, setNickname] = useState(auth.user.user_metadata?.nickname || '');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [nonce, setNonce] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteText, setDeleteText] = useState('');
  const [showDelete, setShowDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [deleted, setDeleted] = useState(false);
  const passwordIdentity = hasPasswordIdentity(auth.user);
  async function run(action, success) {
    setBusy(true); setMessage('');
    try { await action(); setMessage(success); }
    catch (error) { setMessage(error?.message || 'Could not update your account.'); }
    finally { setBusy(false); }
  }
  function changePassword(event) {
    event.preventDefault();
    if (newPassword !== confirmation) { setMessage('The new passwords do not match.'); return; }
    void run(async () => { await auth.updatePassword(oldPassword, newPassword, nonce); setOldPassword(''); setNewPassword(''); setConfirmation(''); setNonce(''); }, 'Password updated.');
  }
  async function deleteAccount(event) {
    event.preventDefault();
    if (deleteText !== 'DELETE') return;
    setBusy(true); setMessage('');
    try {
      const result = await auth.deleteAccount(deletePassword);
      setDeleted(true);
      onDeleted(result.signOutError ? 'Account deleted, but local sign-out failed. Close this tab and reopen the app.' : 'Account deleted. Local guest data remains on this device.');
    } catch (error) {
      setMessage(error?.code === 'PGRST202' ? 'Account deletion is not configured on the server yet.' : (error?.message || 'Could not delete the account.'));
    } finally { setBusy(false); }
  }
  return <section className="account-profile" aria-label="Account settings">
    <h3>Profile</h3>
    <form onSubmit={event => { event.preventDefault(); void run(() => auth.updateNickname(nickname), 'Nickname updated.'); }}>
      <label className="account-field">Nickname<input value={nickname} onChange={event => setNickname(event.target.value)} maxLength={30} required /></label>
      <button disabled={busy || deleted} type="submit">Save nickname</button>
    </form>
    <h3>{passwordIdentity ? 'Change password' : 'Set an email password'}</h3>
    <form onSubmit={changePassword}>
      {passwordIdentity && <label className="account-field">Current password<input type="password" autoComplete="current-password" value={oldPassword} onChange={event => setOldPassword(event.target.value)} required /></label>}
      <label className="account-field">New password<input type="password" autoComplete="new-password" value={newPassword} onChange={event => setNewPassword(event.target.value)} minLength={8} required /></label>
      <label className="account-field">Confirm new password<input type="password" autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} minLength={8} required /></label>
      <label className="account-field">Verification code (if required)<input inputMode="numeric" autoComplete="one-time-code" value={nonce} onChange={event => setNonce(event.target.value)} /></label>
      <button disabled={busy || deleted} type="button" onClick={() => { void run(auth.requestReauthentication, 'Verification code sent. Check your email.'); }}>Send verification code</button>
      <button disabled={busy || deleted} type="submit">{passwordIdentity ? 'Change password' : 'Set password'}</button>
    </form>
    <h3>Delete account</h3>
    {!showDelete ? <button className="disconnect-confirm" type="button" disabled={busy || deleted} onClick={() => setShowDelete(true)}>Delete account</button> : <form onSubmit={deleteAccount}>
      <p>Deleting your account permanently deletes its cloud results. Copies already on devices, including guest results, remain there. Export a backup first if you need one.</p>
      {!passwordIdentity && <p>For security, sign in with Google again immediately before deleting your account.</p>}
      {passwordIdentity && <label className="account-field">Current password<input type="password" autoComplete="current-password" value={deletePassword} onChange={event => setDeletePassword(event.target.value)} required /></label>}
      <label className="account-field">Type DELETE to confirm<input value={deleteText} onChange={event => setDeleteText(event.target.value)} autoComplete="off" required /></label>
      <div className="csv-actions"><button type="button" disabled={busy} onClick={() => { setShowDelete(false); setDeletePassword(''); setDeleteText(''); }}>Cancel</button><button className="disconnect-confirm" type="submit" disabled={busy || deleted || deleteText !== 'DELETE'}>Permanently delete account</button></div>
    </form>}
    {message && <p role="status">{message}</p>}
  </section>;
}
