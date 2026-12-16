-- Apply once in the Supabase SQL Editor. Existing solves remain untouched.
-- Revisions are assigned while holding a per-user row lock until commit, so
-- a later committed change cannot appear behind a client's saved cursor.
begin;

alter table public.cube_solves add column if not exists sync_revision bigint not null default 0;

create table if not exists public.cube_sync_revisions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0
);
alter table public.cube_sync_revisions enable row level security;
revoke all on table public.cube_sync_revisions from public, anon, authenticated;

-- Preserve direct deletions as revisioned tombstones as well as the soft
-- deletions produced by current app versions. One latest tombstone per ID is enough.
create table if not exists public.cube_sync_deletions (
  user_id uuid not null references auth.users(id) on delete cascade,
  solve_id text not null,
  solve jsonb not null,
  sync_revision bigint not null,
  primary key (user_id, solve_id)
);
alter table public.cube_sync_deletions enable row level security;
revoke all on table public.cube_sync_deletions from public, anon, authenticated;

create or replace function public.cube_assign_sync_revision()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.cube_sync_revisions (user_id, revision)
  values (new.user_id, 1)
  on conflict (user_id) do update set revision = public.cube_sync_revisions.revision + 1
  returning revision into new.sync_revision;
  new.updated_at := pg_catalog.clock_timestamp();
  return new;
end;
$$;
revoke all on function public.cube_assign_sync_revision() from public, anon, authenticated;

drop trigger if exists cube_solves_assign_sync_revision on public.cube_solves;
create trigger cube_solves_assign_sync_revision before insert or update on public.cube_solves
for each row execute function public.cube_assign_sync_revision();

create or replace function public.cube_record_sync_deletion()
returns trigger language plpgsql security definer set search_path = '' as $$
declare next_revision bigint;
begin
  -- Cascading account deletion must be able to remove all account data.
  if not exists (select 1 from auth.users u where u.id = old.user_id) then return old; end if;
  insert into public.cube_sync_revisions (user_id, revision)
  values (old.user_id, 1)
  on conflict (user_id) do update set revision = public.cube_sync_revisions.revision + 1
  returning revision into next_revision;
  insert into public.cube_sync_deletions (user_id, solve_id, solve, sync_revision)
  values (old.user_id, old.solve_id, pg_catalog.jsonb_build_object('id', old.solve -> 'id', '__cube_deleted', true), next_revision)
  on conflict (user_id, solve_id) do update set solve = excluded.solve, sync_revision = excluded.sync_revision;
  return old;
end;
$$;
revoke all on function public.cube_record_sync_deletion() from public, anon, authenticated;
drop trigger if exists cube_solves_record_sync_deletion on public.cube_solves;
create trigger cube_solves_record_sync_deletion after delete on public.cube_solves
for each row execute function public.cube_record_sync_deletion();

create index if not exists cube_solves_sync_revision_idx on public.cube_solves (user_id, sync_revision);
create index if not exists cube_sync_deletions_revision_idx on public.cube_sync_deletions (user_id, sync_revision);

create or replace function public.cube_sync_revision()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select revision from public.cube_sync_revisions where user_id = auth.uid()), 0)::text;
$$;
revoke all on function public.cube_sync_revision() from public, anon;
grant execute on function public.cube_sync_revision() to authenticated;

create or replace function public.cube_sync_changes(p_after text, p_limit integer default 500)
returns table (solve_id text, solve jsonb, sync_revision text)
language sql stable security definer set search_path = '' as $$
  select changes.solve_id, changes.solve, changes.sync_revision::text
  from (
    select s.solve_id, s.solve, s.sync_revision from public.cube_solves s
    where s.user_id = auth.uid() and s.sync_revision > p_after::bigint
    union all
    select d.solve_id, d.solve, d.sync_revision from public.cube_sync_deletions d
    where d.user_id = auth.uid() and d.sync_revision > p_after::bigint
  ) changes
  order by changes.sync_revision
  limit least(greatest(coalesce(p_limit, 500), 1), 500);
$$;
revoke all on function public.cube_sync_changes(text, integer) from public, anon;
grant execute on function public.cube_sync_changes(text, integer) to authenticated;

commit;
