import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

test('authenticated database requests carry the session JWT as a bearer token', async () => {
  let observed;
  const client = createClient('https://example.supabase.co', 'sb_publishable_test', {
    accessToken: async () => 'test-session-jwt',
    global: { fetch: async (_url, options) => { observed = new Headers(options.headers); return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } }); } },
  });
  const { error } = await client.from('cube_solves').select('solve_id');
  assert.equal(error, null);
  assert.equal(observed.get('Authorization'), 'Bearer test-session-jwt');
  assert.equal(observed.get('apikey'), 'sb_publishable_test');
});
