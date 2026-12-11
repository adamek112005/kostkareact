export function hasPasswordIdentity(user) {
  return Boolean(user?.identities?.some(identity => identity.provider === 'email') || user?.app_metadata?.providers?.includes('email'));
}

export function createAccountActions(client) {
  return {
    async signInGoogle(redirectTo) {
      const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
      if (error) throw error;
    },
    async updateNickname(value) {
      const nickname = value.trim();
      if (!nickname || nickname.length > 30) throw new Error('Nickname must contain 1–30 characters.');
      const { error } = await client.auth.updateUser({ data: { nickname } });
      if (error) throw error;
    },
    async updatePassword(user, oldPassword, newPassword, nonce = '') {
      if (newPassword.length < 8) throw new Error('Use at least 8 characters for the new password.');
      const input = { password: newPassword };
      if (hasPasswordIdentity(user)) {
        if (!oldPassword) throw new Error('Enter your current password.');
        input.current_password = oldPassword;
      }
      if (nonce.trim()) input.nonce = nonce.trim();
      const { error } = await client.auth.updateUser(input);
      if (error) throw error;
    },
    async requestReauthentication() {
      const { error } = await client.auth.reauthenticate();
      if (error) throw error;
    },
    async requestPasswordReset(email, redirectTo) {
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
    },
    async updateRecoveredPassword(newPassword) {
      if (newPassword.length < 8) throw new Error('Use at least 8 characters for the new password.');
      const { error } = await client.auth.updateUser({ password: newPassword });
      if (error) throw error;
    },
    async deleteAccount(user, currentPassword) {
      if (!user?.id) throw new Error('Sign in before deleting your account.');
      if (hasPasswordIdentity(user)) {
        if (!currentPassword || !user.email) throw new Error('Enter your current password.');
        const { data, error } = await client.auth.signInWithPassword({ email: user.email, password: currentPassword });
        if (error) throw error;
        if (data.user?.id !== user.id) throw new Error('The confirmed account does not match.');
      }
      const { error } = await client.rpc('delete_own_account');
      if (error) {
        if (/recent authentication/i.test(error.message || '')) throw new Error('Sign out and sign in again before deleting your account.');
        throw error;
      }
      // The server-side deletion already succeeded. Do not retry it if local
      // sign-out encounters a network or storage problem.
      try {
        const result = await client.auth.signOut({ scope: 'local' });
        return { signOutError: result.error || null };
      } catch (error) { return { signOutError: error }; }
    },
  };
}
