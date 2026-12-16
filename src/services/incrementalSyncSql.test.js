import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('migration preserves existing results, orders updates and isolates accounts', async () => {
  const db = new PGlite();
  const a = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const b = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user', true), '')::uuid $$;
      grant usage on schema auth to authenticated;
      create table auth.users (id uuid primary key);
      insert into auth.users values ('${a}'), ('${b}');`);
    await db.exec(await readFile(new URL('../../supabase/schema.sql', import.meta.url), 'utf8'));
    await db.exec(`insert into public.cube_solves (user_id, solve_id, solve) values ('${a}', 'old', '{"id":"old","time":10}');`);
    const migration = await readFile(new URL('../../supabase/incremental_sync.sql', import.meta.url), 'utf8');
    await db.exec(migration);
    await db.exec(migration);
    assert.equal((await db.query('select solve from public.cube_solves')).rows[0].solve.time, 10);
    await db.exec('set role authenticated');
    await db.query("select set_config('test.user', $1, false)", [a]);
    assert.equal((await db.query('select public.cube_sync_revision() as revision')).rows[0].revision, '0');
    await db.exec(`update public.cube_solves set solve = '{"id":"old","time":11}' where solve_id = 'old';
      insert into public.cube_solves (user_id, solve_id, solve) values ('${a}', 'new', '{"id":"new","time":12}');`);
    const changes = await db.query("select * from public.cube_sync_changes('0', 500)");
    assert.deepEqual(changes.rows.map(row => [row.solve_id, row.sync_revision]), [['old', '1'], ['new', '2']]);
    await db.exec("delete from public.cube_solves where solve_id = 'old'");
    const deleted = await db.query("select * from public.cube_sync_changes('2', 500)");
    assert.deepEqual(deleted.rows.map(row => [row.solve_id, row.sync_revision, row.solve.__cube_deleted]), [['old', '3', true]]);
    await db.exec(`insert into public.cube_solves (user_id, solve_id, solve) values ('${a}', 'old', '{"id":"old","time":13}');`);
    const recreated = await db.query("select * from public.cube_sync_changes('2', 500)");
    assert.deepEqual(recreated.rows.map(row => [row.solve_id, row.sync_revision]), [['old', '3'], ['old', '4']]);
    await assert.rejects(db.exec('select * from public.cube_sync_revisions'), /permission denied/i);
    await db.exec('reset role');
    await db.exec('set role authenticated');
    await db.query("select set_config('test.user', $1, false)", [b]);
    assert.deepEqual((await db.query("select * from public.cube_sync_changes('0', 500)")).rows, []);
    assert.equal((await db.query('select public.cube_sync_revision() as revision')).rows[0].revision, '0');
    await db.exec('reset role');
    await db.exec(`delete from auth.users where id = '${a}'`);
    assert.equal((await db.query(`select count(*)::int as n from public.cube_sync_deletions where user_id = '${a}'`)).rows[0].n, 0);
    await db.exec('set role anon');
    await assert.rejects(db.exec('select public.cube_sync_revision()'), /permission denied/i);
  } finally { await db.close(); }
});
