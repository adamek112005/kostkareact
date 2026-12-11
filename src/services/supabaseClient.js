import { createClient } from '@supabase/supabase-js';
import { createAuthStorage } from './authStorage.js';

// Publishable keys identify the project; database RLS is responsible for
// restricting access. Never put a secret/service-role key in the browser.
const PROJECT_URL = 'https://zpakjerzqaydyylizbrj.supabase.co';
const PUBLISHABLE_KEY = 'sb_publishable_bIh-OqRD6DdiMuN34HwEVQ_yRmmN9VF';

export const supabase = createClient(PROJECT_URL, PUBLISHABLE_KEY, { auth: { storage: createAuthStorage() } });
