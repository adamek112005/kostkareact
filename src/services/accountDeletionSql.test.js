import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('account deletion requires a recent session and removes only its owner', async () => {
  const db = new PGlite();
  const userA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const userB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const freshA = '11111111-1111-4111-8111-111111111111';
  const staleA = '22222222-2222-4222-8222-222222222222';
  const freshB = '33333333-3333-4333-8333-333333333333';
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.jwt() returns jsonb language sql stable as
        $$ select coalesce(nullif(current_setting('test.claims', true), ''), '{}')::jsonb $$;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
      create table auth.users (id uuid primary key);
      create table auth.sessions (id uuid primary key, user_id uuid references auth.users(id) on delete cascade, created_at timestamptz not null);
      create table public.cube_solves (user_id uuid references auth.users(id) on delete cascade, solve_id text);
      insert into auth.users values ('${userA}'), ('${userB}');
      insert into auth.sessions values ('${freshA}', '${userA}', now()), ('${staleA}', '${userA}', now() - interval '20 minutes'), ('${freshB}', '${userB}', now());
      insert into public.cube_solves values ('${userA}', 'a'), ('${userB}', 'b');
    `);
    await db.exec(await readFile(new URL('../../supabase/account_management.sql', import.meta.url), 'utf8'));
    await db.exec('set role anon');
    await assert.rejects(db.exec('select public.delete_own_account()'), /permission denied/i);
    await db.exec('reset role');
    await db.exec('set role authenticated');
    const claims = async (user, session) => db.query("select set_config('test.claims', $1, false)", [JSON.stringify({ sub: user, session_id: session })]);
    await claims(userA, staleA);
    await assert.rejects(db.exec('select public.delete_own_account()'), /Recent authentication required/);
    await claims(userA, freshB);
    await assert.rejects(db.exec('select public.delete_own_account()'), /Recent authentication required/);
    await claims(userA, freshA);
    await db.exec('select public.delete_own_account()');
    await db.exec('reset role');
    const users = await db.query('select id from auth.users order by id');
    const solves = await db.query('select solve_id from public.cube_solves order by solve_id');
    assert.deepEqual(users.rows.map(row => row.id), [userB]);
    assert.deepEqual(solves.rows.map(row => row.solve_id), ['b']);
  } finally { await db.close(); }
});
