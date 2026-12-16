-- Temporary, per-account transfer queues. Apply after incremental_sync.sql.
-- Historical cloud results are purged only after every selected recipient
-- confirms that the complete transfer was saved locally.
begin;

create table if not exists public.cube_transfer_devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null,
  name text not null,
  last_seen timestamptz not null default now(),
  primary key (user_id, device_id)
);
create table if not exists public.cube_transfers (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  sender_device text not null,
  part_count integer not null check (part_count > 0),
  status text not null default 'preparing' check (status in ('preparing', 'ready')),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
create table if not exists public.cube_transfer_parts (
  user_id uuid not null,
  transfer_id uuid not null,
  part_index integer not null check (part_index >= 0),
  payload jsonb not null,
  primary key (user_id, transfer_id, part_index),
  foreign key (user_id, transfer_id) references public.cube_transfers(user_id, id) on delete cascade,
  check (jsonb_typeof(payload) = 'object')
);
create table if not exists public.cube_transfer_recipients (
  user_id uuid not null,
  transfer_id uuid not null,
  device_id text not null,
  acknowledged_at timestamptz,
  primary key (user_id, transfer_id, device_id),
  foreign key (user_id, transfer_id) references public.cube_transfers(user_id, id) on delete cascade,
  foreign key (user_id, device_id) references public.cube_transfer_devices(user_id, device_id)
);

alter table public.cube_transfer_devices enable row level security;
alter table public.cube_transfers enable row level security;
alter table public.cube_transfer_parts enable row level security;
alter table public.cube_transfer_recipients enable row level security;
revoke all on public.cube_transfer_devices, public.cube_transfers, public.cube_transfer_parts, public.cube_transfer_recipients from public, anon;
grant select, insert, update, delete on public.cube_transfer_devices, public.cube_transfers, public.cube_transfer_parts, public.cube_transfer_recipients to authenticated;

drop policy if exists cube_transfer_devices_own on public.cube_transfer_devices;
create policy cube_transfer_devices_own on public.cube_transfer_devices to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists cube_transfers_own on public.cube_transfers;
create policy cube_transfers_own on public.cube_transfers to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists cube_transfer_parts_own on public.cube_transfer_parts;
create policy cube_transfer_parts_own on public.cube_transfer_parts to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists cube_transfer_recipients_own on public.cube_transfer_recipients;
create policy cube_transfer_recipients_own on public.cube_transfer_recipients to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Skip legacy deletion notifications only for the carefully checked cleanup
-- below. Older clients otherwise might erase their still-local histories.
create or replace function public.cube_record_sync_deletion()
returns trigger language plpgsql security definer set search_path = '' as $$
declare next_revision bigint;
begin
  if current_setting('cube.transfer_purge', true) = 'on' then return old; end if;
  if not exists (select 1 from auth.users u where u.id = old.user_id) then return old; end if;
  insert into public.cube_sync_revisions (user_id, revision) values (old.user_id, 1)
  on conflict (user_id) do update set revision = public.cube_sync_revisions.revision + 1
  returning revision into next_revision;
  insert into public.cube_sync_deletions (user_id, solve_id, solve, sync_revision)
  values (old.user_id, old.solve_id, pg_catalog.jsonb_build_object('id', old.solve -> 'id', '__cube_deleted', true), next_revision)
  on conflict (user_id, solve_id) do update set solve = excluded.solve, sync_revision = excluded.sync_revision;
  return old;
end;
$$;
revoke all on function public.cube_record_sync_deletion() from public, anon, authenticated;

create or replace function public.cube_acknowledge_transfer(p_transfer uuid, p_device text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid(); expected integer; actual integer;
begin
  if owner_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select part_count into expected from public.cube_transfers
    where user_id = owner_id and id = p_transfer and status = 'ready' for update;
  if not found then return false; end if;
  select count(*) into actual from public.cube_transfer_parts where user_id = owner_id and transfer_id = p_transfer;
  if actual <> expected then raise exception 'Transfer is incomplete'; end if;
  if exists (
    select 1 from public.cube_transfer_parts p
    where p.user_id = owner_id and p.transfer_id = p_transfer
      and (p.part_index >= expected or jsonb_typeof(p.payload -> 'solves') is distinct from 'array'
        or jsonb_typeof(p.payload -> 'deleted') is distinct from 'array'
        or jsonb_typeof(p.payload -> 'legacy') is distinct from 'array')
  ) then raise exception 'Invalid transfer parts'; end if;
  if exists (
    with parts as (select p.payload from public.cube_transfer_parts p where p.user_id = owner_id and p.transfer_id = p_transfer),
    represented as (
      select item ->> 'id' as id from parts cross join lateral pg_catalog.jsonb_array_elements(parts.payload -> 'solves') item
      union
      select case when pg_catalog.jsonb_typeof(item) = 'object' then item ->> 'id' else item #>> '{}' end
      from parts cross join lateral pg_catalog.jsonb_array_elements(parts.payload -> 'deleted') item
    ), manifest as (
      select item ->> 'id' as id, item ->> 'revision' as revision
      from parts cross join lateral pg_catalog.jsonb_array_elements(parts.payload -> 'legacy') item
    )
    select 1 from manifest m left join represented r on r.id = m.id
    where m.id is null or m.revision is null or m.revision !~ '^(0|[1-9][0-9]*)$' or r.id is null
  ) then raise exception 'Transfer does not cover all cloud results'; end if;
  update public.cube_transfer_recipients set acknowledged_at = pg_catalog.clock_timestamp()
    where user_id = owner_id and transfer_id = p_transfer and device_id = p_device;
  if not found then raise exception 'Device is not a recipient' using errcode = '42501'; end if;
  if exists (select 1 from public.cube_transfer_recipients where user_id = owner_id and transfer_id = p_transfer and acknowledged_at is null) then return false; end if;
  perform pg_catalog.set_config('cube.transfer_purge', 'on', true);
  delete from public.cube_solves s using (
    select item ->> 'id' as solve_id, (item ->> 'revision')::bigint as revision
    from public.cube_transfer_parts p
    cross join lateral pg_catalog.jsonb_array_elements(p.payload -> 'legacy') item
    where p.user_id = owner_id and p.transfer_id = p_transfer
  ) manifest
  where s.user_id = owner_id and s.solve_id = manifest.solve_id and s.sync_revision = manifest.revision;
  perform pg_catalog.set_config('cube.transfer_purge', 'off', true);
  delete from public.cube_transfers where user_id = owner_id and id = p_transfer;
  return true;
end;
$$;
revoke all on function public.cube_acknowledge_transfer(uuid, text) from public, anon;
grant execute on function public.cube_acknowledge_transfer(uuid, text) to authenticated;

create or replace function public.cube_transfer_legacy_page(p_after text default '', p_limit integer default 500)
returns table (solve_id text, solve jsonb, sync_revision text)
language sql stable security definer set search_path = '' as $$
  select s.solve_id, s.solve, s.sync_revision::text from public.cube_solves s
  where s.user_id = auth.uid() and s.solve_id > p_after
  order by s.solve_id limit least(greatest(coalesce(p_limit, 500), 1), 500);
$$;
revoke all on function public.cube_transfer_legacy_page(text, integer) from public, anon;
grant execute on function public.cube_transfer_legacy_page(text, integer) to authenticated;
commit;
