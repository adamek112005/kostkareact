import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccountActions, hasPasswordIdentity } from './accountActions.js';

const emailUser = { id: 'alice', email: 'alice@example.invalid', identities: [{ provider: 'email' }] };

test('Google OAuth uses the provider and expected redirect', async () => {
  let received;
  const actions = createAccountActions({ auth: { async signInWithOAuth(value) { received = value; return { error: null }; } } });
  await actions.signInGoogle('https://example.invalid/app/');
  assert.deepEqual(received, { provider: 'google', options: { redirectTo: 'https://example.invalid/app/' } });
});

test('nickname validation and password changes use Supabase user metadata', async () => {
  const updates = [];
  const actions = createAccountActions({ auth: { async updateUser(value) { updates.push(value); return { error: null }; } } });
  await actions.updateNickname(' Cube Fan ');
  await assert.rejects(actions.updateNickname('   '), /Nickname/);
  await assert.rejects(actions.updatePassword(emailUser, '', 'new-password'), /current password/);
  await actions.updatePassword(emailUser, 'old-password', 'new-password');
  assert.deepEqual(updates, [{ data: { nickname: 'Cube Fan' } }, { password: 'new-password', current_password: 'old-password' }]);
  assert.equal(hasPasswordIdentity({ identities: [{ provider: 'google' }] }), false);
});

test('password verification codes are sent and included when provided', async () => {
  const calls = [];
  const actions = createAccountActions({ auth: {
    async reauthenticate() { calls.push('send'); return { error: null }; },
    async updateUser(value) { calls.push(value); return { error: null }; },
  } });
  await actions.requestReauthentication();
  await actions.updatePassword(emailUser, 'old-password', 'new-password', ' 123456 ');
  assert.deepEqual(calls, ['send', { password: 'new-password', current_password: 'old-password', nonce: '123456' }]);
});

test('password recovery uses email redirect and saves the new password', async () => {
  const calls = [];
  const client = { auth: {
    async resetPasswordForEmail(email, options) { calls.push(['reset', email, options]); return { error: null }; },
    async updateUser(value) { calls.push(['update', value]); return { error: null }; },
  } };
  const actions = createAccountActions(client);
  await actions.requestPasswordReset('person@example.invalid', 'https://example.invalid/app/');
  await actions.updateRecoveredPassword('new-password');
  await assert.rejects(actions.updateRecoveredPassword('short'), /8 characters/);
  assert.deepEqual(calls, [['reset', 'person@example.invalid', { redirectTo: 'https://example.invalid/app/' }], ['update', { password: 'new-password' }]]);
});

test('deletion reauthenticates, deletes only caller via parameterless RPC and signs out locally', async () => {
  const calls = [];
  const client = {
    auth: {
      async signInWithPassword(value) { calls.push(['reauth', value]); return { data: { user: emailUser }, error: null }; },
      async signOut(value) { calls.push(['signout', value]); return { error: null }; },
    },
    async rpc(...args) { calls.push(['rpc', ...args]); return { error: null }; },
  };
  const result = await createAccountActions(client).deleteAccount(emailUser, 'old-password');
  assert.equal(result.signOutError, null);
  assert.deepEqual(calls, [['reauth', { email: emailUser.email, password: 'old-password' }], ['rpc', 'delete_own_account'], ['signout', { scope: 'local' }]]);
});

test('failed reauthentication or mismatched user prevents deletion', async () => {
  let called = false;
  const client = { auth: { async signInWithPassword() { return { data: { user: { id: 'other' } }, error: null }; } }, async rpc() { called = true; } };
  await assert.rejects(createAccountActions(client).deleteAccount(emailUser, 'password'), /does not match/);
  assert.equal(called, false);
});

test('failed RPC never signs out; a failed local sign-out does not retry deletion', async () => {
  let signouts = 0;
  const googleUser = { id: 'alice', identities: [{ provider: 'google' }] };
  const client = { auth: { async signOut() { signouts++; throw new Error('storage'); } }, async rpc() { return { error: new Error('Recent authentication required') }; } };
  const actions = createAccountActions(client);
  await assert.rejects(actions.deleteAccount(googleUser), /Sign out and sign in again/);
  assert.equal(signouts, 0);
  client.rpc = async () => ({ error: null });
  assert.match((await actions.deleteAccount(googleUser)).signOutError.message, /storage/);
  assert.equal(signouts, 1);
});
