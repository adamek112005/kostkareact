-- Run in the SQL editor of the project's Supabase instance.
-- Each user can access only their own results, including through the public API.
create table if not exists public.cube_solves (
  user_id uuid not null references auth.users(id) on delete cascade,
  solve_id text not null,
  solve jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, solve_id),
  constraint cube_solves_solve_object check (jsonb_typeof(solve) = 'object')
);

alter table public.cube_solves enable row level security;
revoke all on public.cube_solves from anon;
grant select, insert, update, delete on public.cube_solves to authenticated;

drop policy if exists cube_solves_select_own on public.cube_solves;
create policy cube_solves_select_own on public.cube_solves for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists cube_solves_insert_own on public.cube_solves;
create policy cube_solves_insert_own on public.cube_solves for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists cube_solves_update_own on public.cube_solves;
create policy cube_solves_update_own on public.cube_solves for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists cube_solves_delete_own on public.cube_solves;
create policy cube_solves_delete_own on public.cube_solves for delete to authenticated
  using ((select auth.uid()) = user_id);
