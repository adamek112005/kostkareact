import { createClient } from '@supabase/supabase-js';
import { createAuthStorage } from './authStorage.js';

// Publishable keys identify the project; database RLS is responsible for
// restricting access. Never put a secret/service-role key in the browser.
const PROJECT_URL = 'https://zpakjerzqaydyylizbrj.supabase.co';
const PUBLISHABLE_KEY = 'sb_publishable_bIh-OqRD6DdiMuN34HwEVQ_yRmmN9VF';

export const supabase = createClient(PROJECT_URL, PUBLISHABLE_KEY, { auth: { storage: createAuthStorage() } });

export async function assertGoogleEnabled() {
  const response = await fetch(`${PROJECT_URL}/auth/v1/settings`, { headers: { apikey: PUBLISHABLE_KEY } });
  if (!response.ok) throw new Error('Could not check Google sign-in. Please try again.');
  const settings = await response.json();
  if (!settings.external?.google) throw new Error('Google sign-in is not enabled for this app yet.');
}
